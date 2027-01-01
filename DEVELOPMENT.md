# GlobeRun 개발자 및 AI 에이전트 유지보수 가이드 (DEVELOPMENT.md)

- **프로젝트명:** GlobeRun: Monster Chase Racing
- **스튜디오 / 기획·개발:** HERSOFT / Hyoungshick Kim (1인 기획자)
- **라이브 서비스 URL:** `https://hyoungshick.github.io/globerun/`
- **GitHub 저장소:** `https://github.com/hyoungshick/globerun`
- **지원 플랫폼:** 데스크톱·모바일 웹 브라우저(PWA), iOS(App Store · Capacitor), Android(Google Play · Capacitor)

본 문서는 **인간 개발자**와 **AI 코딩 에이전트**(Gemini, Claude Code, Cursor, GitHub Copilot 등)가 프로젝트의 구조, 물리·사운드·AI 수식, 상태 머신, 확장 절차 및 런타임 안전 수칙을 빠르게 파악하고 안전하게 기능을 개선할 수 있도록 작성된 기술 명세서입니다.

> **코드를 고치기 전에 [`AGENTS.md`](AGENTS.md)를 먼저 읽으세요.** 타이머 수명(`TourScope`), 런 단위 정리(`RUN_RELEASES`), 입력·실행 허가(`Gate`, `DrivingInput`), 시간(`RunClock`), 판 결과(`RunEnd`)를 어떻게 써야 하는지와 그것을 지키게 하는 테스트가 정리되어 있습니다.

## 1. 아키텍처 개요 및 빌드 구조

GlobeRun은 별도의 백엔드 서버나 유료 API 키 없이 정적 파일 호스팅(GitHub Pages)과 모바일 WebView(Capacitor)에서 즉시 구동되도록 설계된 **무서버(Zero-Backend) 클라이언트 완결형 3D 웹 아케이드 게임**입니다.

- **배포 번들 (`index.html` + `vendor/` + `assets/`):** 게임 코드, HTML UI, 3D 절차적 에셋, Base64 인코딩 오디오(BGM 7종 + 영어 중계·응원 음성 26종)는 `index.html` 하나로 통합됩니다. 런타임 라이브러리(Three.js r128, GLTFLoader, 후처리 패스, Cannon.js), 정적 Tailwind CSS, 웹폰트, 세계지도(`land-110m.json`)는 `vendor/`에, 녹음 효과음(Kenney CC0/MIT)은 `assets/sfx/`에 있어 CDN 없이 오프라인과 앱 스토어 빌드에서 그대로 동작합니다.
- **모듈형 소스 파이프라인 (`src/` → `scripts/build.js` → `index.html`):** 유지보수와 AI 에이전트의 컨텍스트 효율을 위해 소스는 역할별 7개 모듈(`src/01` ~ `src/06`)로 분리되어 있습니다. 수정 작업은 반드시 `src/` 하위 모듈에서 수행한 뒤 `npm run build`(`node scripts/build.js`)로 `index.html`을 재생성하고 문법 검사를 통과시켜야 합니다.

> **AI 에이전트 컨텍스트 주의사항:** `src/01b_gemini_audio_assets.js` 파일(약 1.33MB)은 전체 용량의 67%를 차지하는 순수 Base64 MP3 문자열 데이터입니다. 새로운 오디오 에셋을 추가·교체하는 작업이 아니라면 **절대 `01b_gemini_audio_assets.js`나 빌드된 `index.html` 전체를 LLM 컨텍스트로 통째로 읽지 말고**, 나머지 6개 코드 모듈(`각 50~143KB`)만 선택적으로 읽고 수정하세요.

## 2. 디렉터리 구조 및 7개 코어 모듈 맵

| 모듈 경로 (`src/`) | 라인 수 / 크기 | `index.html` 시작 줄 | 핵심 싱글턴 및 함수 | 담당 역할 |
| :--- | :---: | :---: | :--- | :--- |
| `01_head_and_ui.html` | 914줄 / 54KB | 1 | DOM 레이아웃, Tailwind 스타일, 모달·HUD 요소 | 3D 뷰포트, 2D 이펙트 캔버스(`#speedFXCanvas`), 지구본 로비, 보스 인트로, 주행 HUD, 결과 포스터, 엔딩 크레딧 DOM 정의 |
| `01b_gemini_audio_assets.js` | 39줄 / 1.33MB | 947 | `GEMINI_AUDIO_ASSETS` | Gemini Lyria 3.5 생성 BGM 7종(도시 권역별 6종 + 엔딩 1종) 및 영어 중계·응원 음성 26종 Base64 데이터 URI |
| `02_wasm_and_audio.js` | 1,949줄 / 112KB | 986 | `WASM_KERNEL_B64`, `I18N`, `CHALLENGE_PROFILE`, `CITY_BGM_PROFILES`, `GLOBE_CITIES`, `MOUNTS`, `SoundStudio` | WebAssembly 속도 보간 커널, 한/영 다국어 사전, 난이도 상수, 17개 글로벌 지역 정의, 5종 탈것 스펙, 하이브리드 WebAudio + BGM 사운드 엔진 |
| `03_textures_globe_mascots.js` | 2,268줄 / 134KB | 2,933 | `Tex`, `KenneyKayKitFactory`, `createEarthGlobeScene`, `buildPlayerMountsGroup` | 절차적 캔버스 텍스처, GLSL 수면 셰이더, 3D 지구본 및 핀, 5종 플레이어 탈것·마스코트 라이더, 도시별 1.92배 거대 변신 보스 및 랜드마크 3D 메쉬 생성 |
| `04_physics_and_fx.js` | 1,941줄 / 93KB | 5,201 | `OpeningActionGuide`, `ReplayDirector`, `CrumpleEngine`, `PhysicsArena`, `FXPool` | Cannon.js 강체 물리 연동, 실시간 차체 찌그러짐(`CrumpleEngine`), 대시/슈퍼대시 BP 연산, 보스·차량·트램·건물 충돌, `?` 아이템 박스, 3D 파편·연기·스키드마크 풀 |
| `02b_sfx_bank.js` | 133줄 | - | `SfxBank`, `SFX_SAMPLE_NAMES` | `assets/sfx/*.mp3` 비동기 로드, 원샷 재생(피치·게인 랜덤화, 직전 샘플 회피), 이음매 없는 루프 채널(엔진·부스트 추진·타이어 스키드) |
| `05_openworld_signs_agents_items.js` | 2,154줄 / 105KB | 7,142 | `world`, `buildCityOpenWorld`, `fetchRealOsmOpenWorld`, `updateRunawayBossAI`, `shatterBossIntoPieces` | ArcGIS 위성 타일 매핑, OpenStreetMap Overpass 실시간 도로망 파싱 및 오프라인 블루프린트 폴백, 시민 차량·트램·보행자 스폰, 보스 주행·회피·무기·산산조각 파괴 |
| `05b_render_fx_and_feel.js` | 774줄 | - | `RenderFX`, `SparkFX`, `FeelFX`, `GRADE_SHADER`, `createProceduralSkyMaterial` | HDR 후처리 파이프라인(MSAA, 선택적 블룸, 그레이딩 패스), 환경맵 IBL, 절차적 하늘, 적응형 품질 단계, GPU 스파크, 타격감 이벤트 처리(카메라 롤 셰이크, 반동, FOV 펀치, 보스 피격 섬광, 월드 데미지 숫자, 햅틱) |
| `05c_traffic_and_difficulty.js` | 369줄 | - | `StageDifficulty`, `TrafficDirector`, `CityTraffic`, `CITY_TRAFFIC_MIX` | 클리어 수에 따른 난이도 곡선(차량 수, 보스 HP·속도·무기 주기, 양보 확률), 다차선 교통과 양보·회피, 시야 밖 재배치, 도시별 교통 수단(스쿠터, 블랙캡, 낙타, 소 등) |
| `05d_boss_life.js` | 501줄 | - | `BossLife`, `BOSS_PERSONA`, `getBossPersona` | 보스 서스펜션·조향·보행 애니메이션, 눈과 눈썹, 도시별 시그니처 기술(도약, 지그재그, 등껍질, 옆치기, 순간이동, 돌풍), 부품 파손과 엔진 정지 |
| `05e_player_systems.js` | 328줄 | - | `MountSkills`, `MOUNT_SKILLS`, `PlayerCondition`, `CoachTutorial` | 탈것별 액티브 스킬(게이지 가득일 때 대시), 하트 손실에 따른 고장 단계(연기, 조향 쏠림, 출력 끊김), 첫 도시 자유 주행의 조작 안내(`CoachTutorial`: 24초로 늘린 자유 주행에서 방향, 점프, 대시, 구르기를 하나씩 권함) |
| `05g_flow_voice_tension.js` | - | - | `HQVoice`, `TensionFX`, `StageFlow`, `ChaseCallouts`, `ResultBrief`, `AutoAdvance`, `TitleIntro`, `TrainingRun` | 타이틀 인트로, 도시 도착 자유 주행 → WARNING → 행패 컷신 → 3-2-1 카운트다운, 본부 무전 음성, 심장박동 긴장 연출, 결과 브리핑, 훈련장(통영 거북선 몬스터 표적) |
| `05h_cloud_save.js` | - | - | `CloudSave` | Firebase 구글 로그인과 Firestore 동기화(설정은 `firebase-config.js`, 가이드는 `docs/FIREBASE_SETUP.md`) |
| `05f_live_atmosphere_and_transit.js` | 333줄 | - | `LiveAtmosphere`, `StageTransit` | 도시 현지 시각·날씨 반영(창문 조명, 가로등 빛웅덩이, 전조등, 뇌우 번개, LIVE 알약), 클리어 후 지구본 비행기 이동과 다음 도시 백그라운드 로딩 |
| `05zd_horizon.js`, `05ze_city_life.js`, `05zf_city_props.js` | - | - | `HorizonView`, `SkyShow`, `CityLife`, `LifeSound`, `CityProps` | 도시별 원경, 밤하늘 연출, 새와 비행체, 노점과 가로등 장식 (Living cities 절 참고) |
| `06_live_api_gameloop_bootstrap.js` | 3,030줄 / 143KB | 9,296 | `app`, `syncLiveCityWeatherAndTime`, `onBossBustedVictory`, `renderSpeedStreaksAndPopups`, `tick`, `bootstrap` | 전역 런타임 상태(`app`), Open-Meteo 실시간 현지 시각·날씨 동기화, 랜덤 월드 투어 잠금, 4막 매트릭스 불릿타임 피날레 카메라, 2D HUD 오버레이 렌더링, 60FPS 메인 루프 및 입력 바인딩 |

루트 디렉터리의 배포·모바일 구성 파일은 다음과 같습니다.

- `manifest.json` / `sw.js` / `icons/`: 가로 모드 전체 화면 PWA 설치 매니페스트, 오프라인 캐시 서비스 워커, 앱 아이콘(`192px`, `512px`) 및 소셜 공유 배너(`og-banner.png`).
- `capacitor.config.json` / `package.json` / `scripts/sync-mobile.js`: `com.hersoft.globerun` 번들 ID 기반 iOS(Xcode) 및 Android(Android Studio) 네이티브 앱 래핑 설정.
- `scripts/build.js`: `src/` 모듈들을 결합하고 모바일 Safe-Area·PWA 메타 태그를 주입하여 `index.html`을 생성한 뒤 `node --check` 문법 검증을 자동 수행하는 빌드 스크립트. `tailwindcss`가 설치되어 있으면 `vendor/tailwind.css`를 다시 만들고, `sw.js`의 캐시 이름과 프리캐시 목록(`vendor/`, `assets/` 전체)을 빌드마다 갱신합니다.
- `scripts/prepare-sfx.py`: Kenney 원본 팩에서 `assets/sfx/*.mp3`를 다시 만드는 스크립트(트림, 피크 정규화, 루프 크로스페이드). 출처와 라이선스는 `assets/sfx/CREDITS.md`.
- `tools/qa/`: Playwright 기반 헤드리스 플레이 테스트(`play.py` 주행 캡처, `hit.py` 보스 타격 장면, `finale.py` 격파 피날레와 결과창, `audio.py` 믹스 레벨과 리미터 확인).
- `privacy.html`: App Store Connect 및 Google Play Console 제출용 개인정보 비수집 명시 페이지.

## 3. 게임 상태 머신(`app.mode`) 및 60FPS 루프 흐름

메인 루프 `tick(nowMs)`(`06_live_api_gameloop_bootstrap.js`)는 `app.mode` 문자열을 기준으로 현재 프레임의 카메라, 물리, AI, 후처리 렌더링을 분기합니다.

```mermaid
flowchart TD
    Title["TitleIntro (HERSOFT 로고 -> GLOBE RUN 타이틀 -> 탭)"] --> Globe
    Globe["globe (3D 지구본 로비 · 도시/탈것 선택)"] -->|"START 클릭: TrainingRun.launchFromLobby() (처음이면 난이도 → 오프닝, 첫 여행 안내 FirstGuide)"| Diving["diving (우주 -> 대기권 줌인 전환)"]
    Diving -->|"StageFlow.startCity(): 훈련장이면 TrainingRun"| Training["driving + phase=training (훈련장 5단계)"]
    Diving -->|"StageFlow.startCity()"| Cruise["driving + phase=cruise (10초 자유 주행, 보스 숨김, 피해 없음; 처음이면 24초와 조작 안내)"]
    Cruise -->|"13초 또는 SKIP"| Warn["driving + phase=warning (WARNING 연출, 사이렌, 감속)"]
    Warn -->|"2.6초"| Intro["bossIntro (2막 컷신: 빌런 난동 -> 내 탈것 부르릉)"]
    Intro -->|"4.35초 경과 또는 클릭/Space"| Count["driving + phase=countdown (3-2-1-GO, 시계/보스 정지; 첫 추격이면 임무 카드 ChaseBrief가 출발을 누를 때까지 대기)"]
    Count -->|"GO"| Driving["driving + phase=chase (실시간 60초 추격전 · 물리/충돌/AI)"]
    Driving -->|"깊은 물 진입 (하마 제외)"| Respawn["respawning (0.48초 도로 위 안전 복귀)"]
    Respawn --> Driving
    Driving -->|"하트 0 또는 제한시간 0초"| StageClearLose["stageClear (패배 결과 포스터 · 재도전)"]
    Driving -->|"보스 HP 0 또는 교량 링아웃: onBossBustedVictory()"| Takedown["finalTakedownCam (4막 5.65초 매트릭스 불릿타임 피날레)"]
    Takedown -->|"17개 전 지역 최초 올클리어 시"| Ending["endingCredits (HERSOFT 엔딩 BGM & 크레딧)"]
    Takedown -->|"일반 스테이지 클리어 시"| StageClearWin["stageClear (3스타 승리 포스터 & 다음 랜덤 출격지 배정)"]
    Ending -->|"닫기"| StageClearWin
    StageClearWin -->|"6.5초 자동 또는 ▶: StageTransit 비행"| Diving
    StageClearLose -->|"재도전"| Diving
    StageClearWin -->|"지구본 복귀"| Globe
```

### 4막 매트릭스 불릿타임 피날레(`finalTakedownCam`, 총 `5.65초`) 타임라인
마지막 일격으로 보스 체력이 `0`이 되면 즉시 결과창을 띄우지 않고 `onBossBustedVictory()`가 아래 4막 시네마틱 시퀀스를 연출합니다.

1. **제1막 (`0.00s ~ 1.35s`, `0.34x` 슬로우 모션 — 충돌 직전 돌격):** 보스를 아직 파괴하지 않은 상태로 충돌 지점 `4.4m` 뒤에 배치하고, 플레이어를 `21.5m` 뒤에서 풀 부스트 화염과 함께 돌격시키며 측면 저각 트래킹 카메라가 추격해 들어갑니다.
2. **제2막 (`1.35s ~ 2.85s`, `0.042x` 초저속 불릿타임 — 격돌 및 300도 회전 카메라):** 접촉 순간 `playMatrixBulletTimeDrop()`과 함께 차체가 찌그러지고(퍼지는 링은 없음, 2026-12), 정지된 불꽃·파편 주위를 3인칭 카메라가 S-커브로 약 302도 공전합니다.
3. **제3막 (`2.85s ~ 4.22s`, `0.28x` 폭발 슬로우 — 산산조각 격파):** `shatterBossIntoPieces(b)`와 `playCatastrophicBossShatter()`가 호출되어 보스의 실제 바퀴·관절 다리·포탑·장갑판 등 최대 38개 부품 메쉬와 26개 용융·강화유리 파편이 3D 중력·바운스 물리로 사방에 흩어지고 플레이어가 화염구를 뚫고 질주합니다. 화염구는 짧은 섬광입니다(반경 약 7.5 m, 느린 화면에서 약 1.8초). 예전처럼 반경 15 m로 4초간 남으면 밝은 빙판에서는 흰 돔이 되어 플레이어 차가 그 안에 묻힌 것처럼 보였습니다. 카메라는 화염을 빠져나오는 플레이어를 따라가 배너 아래에서 끝납니다.
4. **제4막 (`4.22s ~ 5.65s` — `MISSION COMPLETE` 배너 등장):** 파편이 비처럼 쏟아지는 거리 위로 `MISSION COMPLETE` 엠블럼과 승리 팡파르·여성 코파일럿 축하 음성이 재생된 뒤 결과 포스터(또는 17개 지역 올클리어 시 엔딩 크레딧)로 전환됩니다.

## 4. 핵심 서브시스템 기술 명세

### 4.1 가속·지면 마찰 물리 및 충돌 엔진 (`02`, `04`, `06`)
- **점진적 스로틀 스풀업 (`stepVehicleSpeedSmooth`):** 처음 출발 시에는 부드럽게 가속하다가 가속 키를 유지한 시간(`app.throttleHoldSec`, 최대 `6.0s`)이 길어질수록 토크 곡선(`spool`)이 상승해 최고속에 도달합니다.
- **4종 지형별 마찰계수(`surfMu`) 및 구름저항(`rollRes`):**
  - `asphalt` (일반 도로): `surfMu = 1.16` (우천/강설 시 `0.86`), `rollRes = 0.011`, 최상의 코너링 그립과 타이어 마찰음 제공.
  - `gravel` (시골·산골 자갈길): `surfMu = 0.74`, `rollRes = 0.028`, 자연스러운 랠리 드리프트 슬립 및 자갈 튀는 사운드(`playGravelPebblePing`) 발생.
  - `water` (수변·강물): 일반 탈것은 `surfMu = 0.56`, `rollRes = 0.064`로 크게 감속되며 수심 `2.45m` 이상 진입 시 하트 `0.5` 감소 후 도로로 리스폰됩니다. 단, **하마(`hippo`)**는 수륙양용(`surfMu = 1.12`, 최고 `220 km/h` 수영, 깊은 물 리스폰 면제)으로 물길에서 오히려 가속합니다.
  - `offroad` (도로 밖 잔디·모래): 바퀴형(`car`, `bike`)은 `surfMu = 0.68`로 감속·미끄러지지만, 동물형(`hippo`, `dino`)은 `surfMu = 0.94`로 험로 기동력을 유지합니다.
- **부스트 포인트(`app.boostGauge`, `0 ~ 100 BP`) 및 리플렉스 슬로우:**
  - 스테이지 시작 시 `16 BP`가 주어지며, 평시 주행 시 초당 `+2.8 BP`, 드리프트 시 초당 `+6.8 BP`씩 서서히 충전됩니다.
  - 최소 `30 BP` 이상일 때 일반 대시(`Space ×2` 유지 또는 모바일 `BOOST` 버튼) 발동이 가능하며, 사용 후 `1.75s`의 재충전 대기시간이 적용됩니다.
  - `100 BP` 완충 시 대시를 발동하면 우주 워프 터널 연출과 함께 **광속 슈퍼대시(`SUPER DASH`, `2.85s`)**가 터지며 보스 충돌 데미지가 **2배**로 증폭됩니다.
  - 대시/슈퍼대시 중 전방 차량·트램과 충돌 직전 거리에 진입하면 `0.78s` 동안 시간이 `0.36x`로 느려지고 조향력이 `2.35배` 민첩해지는 **리플렉스 불릿타임(`app.reflexSlowTimer`)**이 발동되어 고속 회피를 돕습니다.
- **충돌 데미지 및 전략적 보너스 기믹:**
  - 일반 시민 차량 충돌 시 `-0.5 ❤️`, 대형 버스 충돌 시 `-1.0 ❤️`, 노면 트램·보스 발사체 피격 시 `-0.5 ❤️`가 차감되며 무적시간(`1.15s`)과 연속 콤보 초기화(`app.hitCombo = 0`)가 적용됩니다.
  - 건물 외벽은 비스듬히 스칠 때 속도의 `89%`를 유지하며 벽면을 따라 미끄러지도록(`wall-gliding`) 보정되어 주행 흐름을 끊지 않으며, 수직 속도 성분 `|vn| > 25.0 m/s`(약 `90 km/h` 정면 박치기)일 때만 `-0.25 ❤️` 경미한 데미지가 들어갑니다.
  - **벽면 스램(`WALL SLAM`):** 보스를 타격해 밀쳐낸 직후(`b.wallSlamArmed > 0`) 보스가 건물이나 인도 경계 밖 벽면에 부딪히면 추가 데미지(`+32`)와 스턴이 들어갑니다.
  - **교량 링아웃(`BRIDGE KNOCKOUT`):** 한강대교·금문교 등 교량 구간(`e.isBridge === true`)에서 보스를 측면으로 강하게 밀어내면 다리 아래로 추락시키며 단번에 즉사 격파합니다.

### 4.2 거대 빌런 보스 AI 및 단계별 난이도 스케일링 (`05`)
- **도시 테마별 거대 변신 보스:** 모든 보스는 `1.92배` 스케일로 생성되며 바퀴 회전(`wheels`) 또는 6족/4족 유압 관절 보행(`walker_legs`), 회전 드릴·풍차·프로펠러(`spinRotors`)가 실시간 애니메이션됩니다. 체력이 `58%` 이하로 떨어지면 메카 날개와 상부 주포가 전개되는 **변신 모드(`b.isTransformed`)**에 돌입하고 에너지탄·화전·기뢰(`spawnBossWeaponProjectile`) 발사 주기가 `4.1s → 3.1s`로 빨라집니다.
- **근접 반응형 회피 기동(`EVASIVE JUKE`):** 플레이어가 후방 `34m`(대시 중 `44m`) 이내로 파고들면 보스가 타이어 연기와 스키드마크, 차체 롤링을 동반하며 반대 차선 끝(`±0.82 * halfW`)으로 급회피(`b.evadeTimer`)하고, 일정 확률로 역방향 **더블 페인트(`b.evadeFeintFlipped`)**까지 구사합니다. 이때 플레이어의 근접 자동 조향 보정(`conePull`)이 약화되므로 플레이어가 직접 회피 방향을 읽고 조향해야 명중합니다.
- **피해 누적 감속 및 스테이지별 난이도 상승:** 보스는 부서질수록 장갑판이 떨어져 나가며(`detachBossArmorPanelsForHp`) 최고 속도가 `100% → 74%`까지 점진적으로 감소합니다. 스테이지를 클리어할 때마다(`app.currentStageStep` 증가) 다음 판의 보스 최대 체력이 `+2.5%` 증가하고, 도심 통행 차량은 스테이지당 `+3대`(시골길 `+2대`) 늘어나며, 거리의 `?` 랜덤 아이템 박스는 스테이지당 `2개`씩 미세하게 줄어듭니다(최소 `34개` 보장).

### 4.3 하이브리드 사운드 스튜디오 (`SoundStudio`, `02`)
- **도시별 Gemini Lyria BGM (`CITY_BGM_PROFILES`):** 17개 도시 각각이 분위기별 BGM 에셋(`lyria_bgm_asia_neon`, `lyria_combat_bgm`, `lyria_bgm_euro_grand`, `lyria_bgm_mideast_oasis`, `lyria_bgm_coastal_festival`, `lyria_bgm_americas_rush`)과 고유 재생 배속(`rate`), 지역 음계 인트로 모티프(`notes`)에 매핑됩니다. 남은 시간이 `20.0초` 이하로 떨어지면 `preservesPitch = false` 상태에서 BGM 재생 속도가 `1.12x → 1.42x`까지 가속되며 긴박감을 끌어올립니다.
- **영어 실시간 중계 및 코파일럿 응원 음성:** 주행 상황에 맞춰 남성 아나운서 실황 중계(`playMaleCommentary`: 출발, 교통 회피, 좁은 골목 지름길, 자갈길 드리프트, 벽면 스램, 교량 격파, 하이퍼 워프, 보스 회피, 빈사 상태)와 여성 코파일럿 칭찬 음성(`playFemalePraise`)이 상단 자막 바(`#liveCommentaryBar`) 및 자동 BGM 덕킹(볼륨 감쇠)과 함께 재생됩니다.
- **절차적 물리 효과음:** 4오실레이터 하모닉 V8 엔진음 및 가속 페달 오프 시 배기 백파이어(`playExhaustBackfirePop`), 조향 연동 스테레오 횡풍·돌풍(`playCrosswindGustWhoosh`), 4종 노면별 말발굽·하마·공룡 발소리(`playFootstep`), 다단 차체 구겨짐·강화유리 파편·고철 파열음(`playHeavyMetalCrash`, `playCatastrophicBossShatter`)을 WebAudio 노드로 실시간 합성합니다.

### 4.3.1 믹스 구조와 녹음 효과음 레이어
- **버스 구성:** 효과음(`sfxGain`)과 환경음(`ambMasterGain`)은 글루 컴프레서를 거치고, 음악(`musicBus` → `musicDuck`)과 음성(`voiceBus`)은 그 뒤에서 합쳐져 소프트 클리퍼와 브릭월 리미터(-2.5 dB)를 지나 `masterGain`으로 나갑니다. 리버브는 1.45초 스테레오 홀 IR(14 ms 프리딜레이, 초기 반사, 시간에 따라 어두워지는 꼬리)입니다.
- **HTMLAudio 라우팅:** BGM, 엔딩 음악, 음성 클립 26종은 `createMediaElementSource`로 WebAudio에 연결되고, 각 요소의 `.volume` 쓰기는 부드럽게 보간되는 GainNode로 대체됩니다. 기존 코드의 `audioEl.volume = x`는 그대로 동작하며, `element.volume`이 읽기 전용인 iOS에서도 볼륨, 덕킹, 음소거가 정확히 적용됩니다.
- **덕킹:** `SoundStudio.duckMusic(depth, holdSec)`가 큰 충돌, 피격, 슈퍼 대시, 보스 산산조각 순간에 음악을 잠깐 낮춰 타격음이 묻히지 않게 합니다.
- **녹음 레이어:** 충돌음은 물리로 정해집니다(아래 '충돌의 물리' 참고). `playCatastrophicBossShatter`(전용 마무리 `crash_ko_*`)와 `playDamageHit`(펀치 + 철판)도 녹음만 씁니다. `playBossWeaponFireSFX`(레이저), `playItemPickup`(박스 파괴 + 코인), UI 클릭과 확인음에는 Kenney 샘플이 합성음 위에 겹쳐집니다. 같은 프레임에 두 번 호출되던 보스 타격 크래시는 45 ms 안의 재호출을 합쳐 트랜지언트가 뭉개지지 않습니다.
- **루프:** `SoundStudio._updateRecordedLoops()`가 매 프레임 엔진 루프(자동차, RPM에 따라 피치와 필터), 부스트 추진 루프, 아스팔트 슬립 시 스키드 루프를 제어합니다. 샘플이 아직 로드되지 않았거나 파일이 없으면 조용히 건너뛰므로 합성음만으로도 게임은 정상 동작합니다.

### 4.4 외부 지오·기상 API 연동 및 무중단 오프라인 폴백 (`05`, `06`)
1. **위성 지형 타일:** `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` (`{z}/{y}/{x}` 순서 주의). 로드 실패 시 도시별 고유 지면 색상(`city.groundHex`)으로 즉시 대체됩니다.
2. **실제 도로망 그래프:** `https://overpass-api.de/api/interpreter` 및 백업 `https://overpass.kumi.systems/api/interpreter`에서 반경 도로 노드를 조회하며, 응답 지연(`3.2초` 타임아웃) 또는 오프라인 환경에서는 `buildStructuredOpenWorldBlueprint(city)`가 도시형 격자/대각선 지름길 또는 산악 헤어핀·시골 자갈길 도로망을 결정론적으로 즉시 생성합니다.
3. **실시간 현지 시각 및 기상:** `https://api.open-meteo.com/v1/forecast`로 선택 도시의 실시간 기온·강수·강설을 조회해 낮/노을/밤 조명과 비·눈 파티클, 젖은 노면 마찰계수를 동기화하며, 실패 시 `utcOffsetH` 기반 현지 시각으로 자동 계산합니다.

### 4.5 렌더링 파이프라인과 타격감 레이어 (`05b`)
- **프레임 출력은 반드시 `presentFrame(rawDt)`:** `tick()`의 모든 분기는 `renderer.render()` 대신 `presentFrame(rawDt)`를 호출합니다. 이 함수가 스파크와 타격감 상태를 갱신하고, 이번 프레임에만 카메라에 롤 셰이크·반동·FOV 펀치를 적용해 `RenderFX.render()`로 그린 뒤 카메라를 원래대로 되돌립니다. 게임 로직의 카메라 계산은 이 오프셋을 보지 않습니다.
- **`RenderFX`:** WebGL2에서는 MSAA(데스크톱 4x, 모바일 2x) HalfFloat 렌더 타깃, WebGL1에서는 FXAA를 씁니다. 구성 직후 `checkFramebufferStatus`로 검증해 HDR+MSAA → 8비트+MSAA → 8비트 순으로 내려가며, 모두 실패하면 기존과 같은 직접 렌더로 돌아갑니다. 블룸 임계값이 1.0 이상이라 톤매핑된 일반 표면은 번지지 않고, `toneMapped: false`인 FX(스파크, 플레어, 태양 원반)와 가산 블렌딩이 겹친 부분만 빛납니다. 그레이딩 패스는 색수차, 속도 방사형 블러, 비네트, 피격 붉은 테두리, 섬광, 필름 그레인, 인트로 레터박스, 리플렉스 슬로모 채도 감소를 한 번에 처리합니다.
- **품질 단계:** 옵션의 `✨ GRAPHICS` 버튼이 `자동 → 높음 → 보통 → 낮음`을 순환하며 `localStorage('globerun_gfx_tier')`에 저장합니다. 자동은 데스크톱 높음, 모바일 보통으로 시작하고 프레임 시간 75백분위가 24 ms를 넘으면 한 단계 내립니다(픽셀 비율, 블룸 해상도, 블룸 끄기). QA용으로 `?gfx=high|medium|low` URL 파라미터가 저장값보다 우선합니다.
- **IBL과 하늘:** `updateDynamicSunAndSky()`가 도시 안에서 `RenderFX.updateEnvironment()`로 하늘·지평선·지면·태양을 PMREM 환경맵으로 굽고(값이 바뀔 때만), 반구광은 0.52배로 줄입니다. `skyMesh`는 `createProceduralSkyMaterial()`(그라데이션, 태양 원반과 산란광, 2층 fbm 구름, 밤 별)이며 시간대와 날씨는 `syncProceduralSky()`로 반영됩니다.
- **`FeelFX` 연결 지점:** `PhysicsArena.addImpactFeedback` → `FeelFX.impact`, `losePlayerHearts` → `FeelFX.hurt`, 보스 타격 → `FeelFX.bossHit` + `FeelFX.damageNumber`, 대시 발동 → `FeelFX.boostStart`, 아이템 → `FeelFX.pickup`, 건물 외벽 미끄러짐 → `FeelFX.scrape`. 스테이지 시작 시 `FeelFX.resetForStage()`가 상태와 보스 섬광 머티리얼 캐시를 초기화합니다.
- **2D 오버레이:** `#speedFXCanvas`는 기기 픽셀 비율(최대 1.5, 낮음 단계 1.0)로 그려집니다. `renderSpeedStreaksAndPopups()` 안에서는 캔버스 크기 대신 CSS 픽셀 단위의 `cw.width / cw.height`를 쓰세요.

### 4.6 스테이지 깊이 시스템 (`05c`~`05f`)
- **난이도 곡선:** `StageDifficulty.forStep(step)`가 유일한 기준표입니다(`step` = 클리어한 지역 수, 0~12 구간을 smoothstep으로 보간). 도시 차량 14→32대(시골 8→20대), 보스 HP 배율 0.72→1.12, 보스 속도 배율 0.86→1.00, 무기 재사용 배율 1.55→0.95, 양보 확률 0.94→0.60입니다. 수치를 바꾼 뒤에는 `tools/qa/sim.py`로 단계별 승률을 다시 확인하세요.
- **교통:** 교통 에이전트는 `lane`, `latCur`, `yieldTimer`, `speedMul`, `baseSpeed`를 가집니다. 차선 수는 도로 반폭으로 정해집니다(13 이상 3차선, 8.5 이상 2차선). 플레이어가 같은 차선으로 다가오면 확률적으로 비켜 주고, 마주 오는 차는 경적과 함께 감속하며 피합니다. 재배치는 플레이어 시야 앞쪽(150 m 이내)에서는 하지 않습니다. 같은 방향으로 스치는 접촉(상대 접근 속도 17 미만, 버스 13 미만)은 하트 손실 없는 BUMP입니다.
- **도시별 교통:** `CITY_TRAFFIC_MIX[cityId]`에 종류를 추가하고 `CityTraffic.build()`에 메시를 만들면 됩니다. `soft` 종류(스쿠터, 자전거, 동물, 인력거)는 부딪혀도 하트를 잃지 않고 감속만 합니다. 에이전트의 `hitR`, `hitH`가 충돌 반경과 높이를 덮어씁니다.
- **도로 폭:** 격자 대로는 반폭 15 m(왕복 6차선 30 m, 녹지 중앙분리대), 일반 9.6 m, OSM primary/trunk 14.5 m, secondary 10.4 m, 그 외 8.8 m입니다. 중앙분리대는 시각 요소라 통과할 수 있고, 트램 노선에는 놓지 않습니다.
- **보스 생동감:** `BossLife.attach()`가 스폰 직후 바퀴마다 조향·서스펜션 피벗을 끼우고 차체 앞면에 눈을 붙입니다. `updateAI()`가 기술과 고장을, `animate()`가 시각 효과를 담당하며 `updateRunawayBossAI()`와 인트로에서 호출됩니다. 공중에 뜬 보스(`isAirborne`)는 플레이어가 점프하지 않으면 맞지 않고, 등껍질 기술 중에는 정면 0.35배, 뒤·옆 1.6배 피해입니다(`damageMult`). HP 50%에서 바퀴 하나가 떨어지거나 다리 하나가 부러지고, 25% 이하에서는 주기적으로 1.2초 엔진이 멈춥니다(피해 1.35배).
- **탈것 스킬:** 오픈카 니트로 램(무료 니트로 + 타격 1.5배), 자전거 고스트 위브(3초 차량 통과, 스침 BP 2배), 하마 불도저(3초 무적 돌진), 공룡 포효(교통 날림 + 보스 1.5초 기절). 재사용 대기시간은 `MOUNT_SKILLS[*].cd`, 효과는 `MountSkills.activate()`에 있습니다. 전용 버튼은 없고 좌우 방향을 250 ms 안에 함께 누르면 발동합니다(키보드 ←+→, 터치는 ◀ ▶ 사이 이음매를 엄지로 누르거나 두 손가락). 누른 시각은 입력 이벤트에서 `MountSkills.noteSteerPress()`로 기록하므로 프레임 속도나 슬로모션과 무관하고, 한쪽을 누른 채 반대쪽을 나중에 더하는 보정 조향은 발동하지 않습니다. 터치 조향 패드는 `bindSteerPad()`가 좌표로 구역을 판정해 엄지를 밀어 방향을 바꿀 수 있습니다. 화면의 ✦ 원형 표시는 쿨다운 게이지일 뿐 버튼이 아닙니다.
- **고장 단계:** 잃은 하트 비율 25%/50%/75%에서 연기, 조향 쏠림과 최고속도 5% 감소, 3~5초마다 0.38초 출력 끊김과 10% 감소가 붙습니다. 하트 아이템으로 회복하면 단계도 내려갑니다.
- **코치:** `localStorage('globerun_coach_v1')`가 없을 때 첫 스테이지에서 조향 → 점프(경사로 앞 0.4배 슬로모션) → 대쉬 → 스킬 → 들이받기 순으로 안내합니다. 슬로모션 동안 스테이지 타이머는 멈춥니다. `?coach=1`로 다시 볼 수 있습니다.
- **실시간 분위기:** 도시를 고르면 오프라인이어도 현지 시각으로 낮·저녁·밤이 정해지고, 온라인이면 Open-Meteo 날씨 코드가 비·눈·뇌우·흐림으로 반영됩니다. 밤에는 파사드 텍스처와 같은 배치의 야간 마스크가 emissive로 켜지고 가로등, 빛웅덩이, 교통 전조등·후미등, 플레이어 스포트라이트가 밝아집니다.
- **스테이지 이동:** 승리 피날레 끝에서 `finishHighlightReplayToPoster()`가 결과 모달 대신 `StageTransit.begin()`을 부릅니다(`app.mode = 'flightTransit'`). 비행 중에 다음 도시를 `buildCityOpenWorld()`로 미리 짓고, 비행과 로딩이 모두 끝나면 바로 다이브합니다. 카드의 다시하기와 지구본 버튼은 로딩이 끝난 뒤 처리됩니다. 패배와 전 지역 클리어는 기존 결과 모달과 엔딩 크레딧을 그대로 씁니다.
- **모바일:** 터치 기기는 화면 폭이 아니라 입력 장치로 판별해(`CoachTutorial.isTouch()`) 큰 조향·액션 버튼을 보이고, 기본값으로 자동 가속(옵션 AUTO GAS)을 켭니다. 높이 560 px 미만 터치 화면은 `body.short-h`로 레이더와 보조 버튼을 숨기고 HUD를 축소합니다. 로비는 `fitLobbyToViewport()`가 START 버튼이 화면 안에 들어오도록 패널을 줄입니다.

### 4.6.1 스테이지 흐름, 음성, 긴장 연출 (`05g`)
- **`app.phase`**: `driving` 모드 안의 세부 단계입니다. `cruise`/`warning`/`intro`/`countdown`/`training`에서는 시계가 멈추고(`StageFlow.holdsClock`), `countdown`/`training`에서는 보스 AI도 멈춥니다. 피해는 `chase`에서만 받습니다(`losePlayerHearts` 가드). QA나 시뮬레이션은 `window.__qaSkipFlow = true`로 자유 주행을 건너뜁니다.
- **미션 시계**: 실제 시간(`rawDt`)으로 줄어듭니다. 예전에는 슬로모션(`dt × 0.36`) 중에 시계도 느려져서 카운트다운이 중간에 멈칫했습니다.
- **본부 음성(`HQVoice`)**: `assets/voice/{key}_{n}.mp3`와 `manifest.json`. 기존 캐스터(남)와 코드라이버(여) 클립은 그대로 쓰고, 본부 관제(영국식 여성, 무전 필터)가 시간 경고, 거리, 피해, 결과를 맡습니다. 음성은 영어, 한국어 설정이면 자막만 한국어입니다. 우선순위 0(잡담), 1(일반), 2(반드시, 다른 음성을 끊음).
- **음성 생성**: `tools/voice/lines.py`(대사 목록) → `python3 tools/voice/gen_voice.py [키 접두어]`. Kokoro TTS(sherpa-onnx `kokoro-multi-lang-v1_0`, 화자 21 `bf_emma`)로 만들고 SenseVoice 음성 인식으로 원문과 비교해 점수가 낮으면 속도를 바꿔 다시 만듭니다. 무전 필터와 라우드니스 정규화(-14 LUFS)는 ffmpeg로 처리합니다.
- **긴장 연출(`TensionFX`)**: 남은 시간 30초부터 단계적으로 강해지고, 20초 이하, 하트 1개, 빈사 보스 근접 시 더 강해집니다. 심장박동(72→160 BPM)에 맞춰 화면 가장자리 붉은 맥동, 채도 감소, 색수차, FOV 펄스가 들어가고, 5초 이하는 화면 중앙에 큰 숫자를 띄웁니다.
- **재도전**: 결과 화면의 ↻ 또는 비행 중 재도전은 `StageFlow.quickRetry`로 지구본 강하, 자유 주행, 경고, 행패 컷신을 모두 건너뛰고 도시가 서는 즉시 3-2-1로 갑니다(`rejoinChase`, 약 2.2초; 전에는 약 10초). 이번 여정에서 아직 등장을 못 본 몬스터만 컷신을 보여 줍니다(`StageFlow.met`).
- **결과 브리핑(`ResultBrief`)**: 승리는 남은 시간 6초 이하 `win_clutch`, 하트 30% 이하 `win_hurt`, 풀하트에 시간 45% 이상 `win_perfect`, 나머지 `win_solid`. 패배는 하트 0 `lose_wreck`, 보스 체력 20% 이하 `lose_near`, 55% 이하 `lose_mid`, 그 이상 `lose_far`. 승리 후에는 브리핑을 6.5초 보여 준 뒤 다음 도시로 자동 비행합니다.
- **훈련(`TrainingRun`)**: `TUTORIAL_CITY`(실제 도시가 아닌 훈련장, `noOsm`, 추격 도시 목록에서 제외)에서 통영 거북선 몬스터를 표적으로 삼아 가속, 조향, 점프, 대시 표적 들이받기, 스킬 조합 다섯 단계를 진행합니다. 처음 START를 누르면 자동으로 시작하고 로비 🎓 버튼으로 다시 할 수 있습니다. 완료 여부는 `globerun_training_v1`.
- **실제 지도 데이터**: 게임은 먼저 `assets/osm/{도시 id}.json`(같은 서버)을 읽고, 없을 때만 공용 Overpass 미러 여러 곳에 동시에 요청합니다(9초 제한). 공용 서버는 과부하나 고장이 잦아서, 도시를 추가하거나 옮기면 GitHub Actions의 **Bake OSM maps** 워크플로(`tools/osm/bake_osm.mjs`)를 실행해 지도를 새로 구워 커밋합니다. 데이터는 ODbL이며 타이틀 화면에 OpenStreetMap 출처를 표시합니다. 이 파일들은 서비스 워커 사전 캐시에서 빼고 처음 열 때 캐시합니다.
- **지도 회전**: 강이나 바다가 동서쪽에 있는 도시는 `mapRotDeg`로 실제 OSM 지도를 돌려 물이 북쪽에 오게 합니다(상하이 90°). 위성 타일도 같이 돌립니다. `horizon: 'skyline'`이면 원경 산 대신 스카이라인만 둡니다.

### 4.7 난이도 시뮬레이션 결과 (`tools/qa/sim.py`, 봇 기준)
봇은 경로 위 다음 지점이나 가까운 보스를 향해 조향하고(casual: 반응 0.18초, 방향 잡음 ±0.12 rad, 조향 데드존 0.15 rad), 날아오는 무기는 피하지 않습니다. 그래서 사람보다 승률이 낮게 나오므로 단계 간 상대 비교용으로 쓰세요. 아래는 최종값(램 어시스트, 후반 보스 회피/속도 완화 포함)으로 돌린 결과이며, 각 칸은 5판 기준입니다.

| 탈것 / 봇 | 단계 0 | 단계 3 | 단계 6 | 단계 9 | 단계 12 |
| --- | --- | --- | --- | --- | --- |
| 오픈카 casual | 5/5, 34초 | 4/5 | 3/5 | 2/5 | 1/5 |
| 바이크 casual | 5/5, 40초 | 5/5 | 2/5 | 3/5 | 1/5 |
| 하마 casual | 5/5, 31초 | 5/5 | 5/5 | 5/5 | 3/5 |
| 말 casual | 5/5 | | 4/5 | | 1/5 |
| 공룡 casual | 5/5, 27초 | | 5/5 | | 4/5 |
| 오픈카 / 바이크 expert | | | | | 3/5, 3/5 |

하트 손실 원인은 주로 보스 무기와 교통 정면 충돌입니다. 후반에 오픈카가 시간 초과로 지는 비율이 높아서 단계 12 기준 보스 회피 배율(1.10 → 1.00), 속도 배율(1.00 → 0.96), 무기 쿨다운 배율(0.95 → 1.10), 체력 배율(1.12 → 1.06), 양보 확률(0.60 → 0.66)을 완화했습니다.

그 뒤 실제 OSM 지도(`assets/osm`) 위에서 다시 측정하고, 긴장감 기준으로 여러 차례 조정했습니다. 지표는 승률, 이긴 판의 남은 시간, 아슬아슬한 승리(남은 시간 12초 이하 또는 하트 1.5개 이하), 아까운 패배(보스 체력 30% 이하)입니다. `sim.py` 출력의 `leftOnWin`, `clutchWins`, `nearLosses`가 이 값입니다.

최종 설정은 다음과 같습니다.
- 제한 시간 46초(`CHALLENGE_PROFILE.stageSec`)와 시간 보너스 +3.5초(`DIFF_TIME_BONUS`, 제한 시간을 넘지 않음).
- 보스 체력 0.95+0.10e, 무기 쿨다운 1.45−0.18e, 회피 0.86+0.12e, 속도 0.89+0.09e, 양보 0.92−0.24e, 도심 교통 13+17e.
- 탈것 균형: 오픈카 질량 1.28, 자전거 1.00, 공룡 하트 4개.
- `PaceDirector`(05c): 시간 진행보다 피해 진행이 15%p 넘게 앞서면 보스가 받는 피해를 최대 30% 줄이고, 남은 18초 안에서 25%p 넘게 뒤처지면 최대 30% 늘립니다. 승부가 시계가 끝날 무렵에 갈리도록 하는 장치입니다.

결과(casual 봇, 같은 빌드로 5판씩 두 번, 합계 10판):

| 탈것 | 단계 0 | 단계 6 | 단계 12 |
| --- | --- | --- | --- |
| 오픈카 | 7/10 | 3/10 | 0/10 |
| 자전거 | 4/10 | 3/10 | 1/10 |
| 하마 | 8/10 | 5/10 | 4/10 |
| 공룡 | 9/10 | 9/10 | 6/10 |
| 합계 | 70% | 50% | 28% |

이긴 판의 44%가 아슬아슬한 승리였고, 진 판의 23%가 아까운 패배였습니다. 봇은 무기를 점프로 피하지 않고 자전거 지름길도 쓰지 않으므로, 오픈카와 자전거는 실제보다 낮게 나옵니다. 5판 측정은 같은 설정에서도 승률이 ±25%p까지 흔들리므로 판단은 여러 회차를 합쳐서 합니다.

## 5. 기능 확장 표준 레시피 (Extension Playbooks)

### 5.1 신규 도시(18번째 지역) 및 전용 보스 추가하기
1. `src/02_wasm_and_audio.js`의 `GLOBE_CITIES` 배열에 새 지역 객체를 추가합니다(검증된 실제 위경도 `lat`, `lon`, `utcOffsetH`, `waterSide`, `floraKind`, `boss` 스펙 및 5개 `attractions` 좌표 포함).
2. 같은 파일의 `CITY_BGM_PROFILES`에 새 도시 `id` 키를 추가하고 어울리는 `asset` 키, `rate`, 한/영 테마명(`ko`, `en`), 인트로 음계(`notes`)를 등록합니다.
3. 고유 보스 외형이나 랜드마크 조형물을 커스텀하려면 `src/03_textures_globe_mascots.js`의 `KenneyKayKitFactory.makeRunawayBossVehicle(spec)` 및 `makeAttraction3D(att)` 분기에 `cityTheme` 또는 `att.kind` 케이스를 추가합니다.
4. 도착 안내 음성은 `tools/voice/lines.py`의 `CITIES`에 도시를 추가하고 `python3 tools/voice/gen_voice.py arrive_`로 만듭니다. 교통 구성은 `05c`의 `CITY_TRAFFIC_MIX`, 거리 이름은 `05`의 `cityRoadNames`에 추가합니다.
5. `npm run build`를 실행하면 로비 칩, 월드 투어 총 지역 수(`GLOBE_CITIES.length`), 랜덤 투어 풀, 올클리어 엔딩 조건이 모두 자동으로 새 지역 수에 맞춰 갱신됩니다.

### 5.2 신규 탈것(6번째 Mount) 추가하기
1. `src/02_wasm_and_audio.js`의 `MOUNTS` 객체에 최고속(`maxKmh`), 가속(`accel`), 조향(`turnRate`), 기본 하트(`maxHearts`), 질량(`massFactor`), 소형 지름길 통과 여부(`isSmallMount`), 지형 배율(`offroadMult`, `shallowWaterMult`), 카메라 오프셋을 정의하고 `I18N.ko.mounts` / `I18N.en.mounts`에 이름을 추가합니다.
2. `src/01_head_and_ui.html`의 탈것 선택 그리드에 `class="mount-choice" data-mount="<새_ID>"` 버튼을 추가합니다.
3. `src/03_textures_globe_mascots.js`의 `buildPlayerMountsGroup()`에서 3D 메쉬 그룹(`mountMeshes.<새_ID>`)을 생성해 `playerRoot`에 부착합니다.
4. `src/06_live_api_gameloop_bootstrap.js`의 `tick()` 내 탈것 애니메이션 분기와 `src/02_wasm_and_audio.js`의 `SoundStudio`(`playMountHeroIntroSFX`, `playVoiceOrBoost`, `playFootstep` 또는 `updateFrame`)에 전용 모션·사운드를 연결합니다.

### 5.3 신규 BGM 또는 보이스 오디오 클립 추가하기
`index.html` 용량 비대화를 막기 위해 오디오 클립은 반드시 `ffmpeg`으로 **모노(`-ac 1`), `24000 Hz`, `32 kbps` MP3**로 압축한 뒤 Base64 데이터 URI로 변환하여 `src/01b_gemini_audio_assets.js`에 등록합니다.

```bash
ffmpeg -y -i input.wav -vn -ac 1 -ar 24000 -b:a 32k output_clip.mp3
python3 -c "import base64; print('data:audio/mpeg;base64,' + base64.b64encode(open('output_clip.mp3','rb').read()).decode())"
```

## 6. 유지보수 불변 조건 및 주의해야 할 함정 (Critical Guardrails)

생명주기, 입력, 시간, 저장에 관한 규칙은 [`AGENTS.md`](AGENTS.md)에 있습니다. 아래 표는 그 밖의 렌더링·플랫폼 함정입니다.

| 구분 | 반드시 지켜야 할 규칙 (Invariants & Gotchas) |
| :--- | :--- |
| **Canvas 2D 음수 반지름 금지** | `#speedFXCanvas` 및 미니맵에서 `ctx.ellipse()`, `ctx.arc()`, `ctx.roundRect()`, `ctx.createRadialGradient()` 호출 시 지연 타이머(`age < 0`)나 창 크기 `0×0` 리사이즈로 인해 반지름이 `0` 이하가 되면 브라우저가 즉시 `IndexSizeError`를 던지며 렌더 루프가 멈춥니다. 모든 반지름 인자는 반드시 `Math.max(1.5, ...)`로 감싸고 `age < 0`인 파티클은 렌더링을 건너뛰세요. |
| **랜덤 월드 투어 잠금 규칙** | 최초 1개 지역을 클리어하기 전에는 자유롭게 시작 도시를 고를 수 있지만, 1개 이상 클리어한 순간(`isRandomTourLocked() === true`)부터는 사용자 임의 지역 선택과 지구본 표면 임의 클릭이 잠기며 매 판 클리어 시 `pickRandomNextRegionObject()`가 다음 미클리어 지역을 자동 랜덤 배정해야 합니다. |
| **로비 UI 클린 정책** | 지구본 로비에 도시 텍스트 검색창(`input`)을 다시 추가하거나 지구본 바다·대륙의 빈 표면을 클릭해 임의 좌표로 진입하는 기능을 활성화하지 마세요(오직 등록된 17개 명소 핀만 유효). |
| **다이에게틱 HUD 위치** | 플레이어 체력 하트(`❤️`)와 부스트 게이지 배지는 탈것 아래가 아니라 **라이더 머리 바로 위**(`playerRoot.position.y + lookY + 1.55` 투영 좌표)에 표시되어야 하며, 보스 체력 게이지와 거리는 보스 상단 및 화면 외곽 레이더 링에 함께 표시되어야 합니다. |
| **올클리어 엔딩 크레딧 표기** | 전 지역(`GLOBE_CITIES.length`) 클리어 시 열리는 `#grandEndingCreditsModal`에는 엔딩 전용 음악(`lyria_ending_bgm`)과 함께 회사명 **`HERSOFT`** 및 1인 기획자 **`Hyoungshick Kim`** 표기가 정확히 유지되어야 합니다. |
| **렌더 호출 단일화** | 새 게임 모드나 컷신을 추가할 때 `renderer.render(scene, camera)`를 직접 부르지 말고 `presentFrame(rawDt)`를 호출하세요. 직접 호출하면 후처리, 스파크, 카메라 셰이크 복원이 모두 빠집니다. |
| **HDR 색 값** | 새 FX를 블룸으로 빛나게 하려면 머티리얼에 `toneMapped: false`를 주고 색을 1.0보다 크게 지정하세요. 일반 표면 머티리얼은 톤매핑을 유지해야 화면이 하얗게 날아가지 않습니다. 커스텀 `ShaderMaterial`을 PMREM이나 렌더 타깃에 그릴 때는 `#include <encodings_fragment>`를 넣어야 합니다(빠뜨리면 RGBE 디코딩이 깨져 장면이 검게 렌더됩니다). |
| **오디오 요소 볼륨** | `<audio>` 요소의 `.volume`은 WebAudio 게인으로 가로채어집니다. 새 음성이나 음악을 추가하면 `SoundStudio._routeMediaElementsThroughMixer()`가 연결하도록 `voicePlayers`에 넣거나 같은 방식으로 라우팅하세요. |
| **브라우저 샌드박스·모바일 호환** | `alert()`, `confirm()`, `prompt()`는 WebView와 임베디드 프레임에서 차단되므로 인게임 모달만 사용하세요. `localStorage` 접근은 항상 `try / catch`로 감싸고, 오디오 재생은 반드시 최초 사용자 입력(`pointerdown` / `keydown`) 시 `SoundStudio.unlock()`을 거치도록 유지하세요. |

## 7. 빌드, 검증 및 모바일 스토어 배포 워크플로우

코드 수정 후 커밋하기 전에 아래 순서대로 검증을 수행합니다.

```bash
# 1. src/ 모듈 통합 빌드 -> index.html 생성 및 JS 문법(node --check) 자동 검증
npm run build

# 2. 로컬 정적 웹 서버 실행 후 브라우저 테스트 (http://localhost:8080)
npm run serve

# 3. Capacitor 모바일 디렉터리(./www) 동기화 (iOS / Android 빌드 시, vendor/와 assets/도 함께 복사)
npm run mobile:sync

# 4. (선택) 헤드리스 QA: Playwright 설치 후 로컬 서버를 띄운 상태에서
python3 tools/qa/play.py /tmp/shots 12      # 로비·인트로·주행 캡처, 콘솔 오류, 렌더 상태
python3 tools/qa/hit.py /tmp/hit super      # 슈퍼 대시 보스 타격 장면
python3 tools/qa/audio.py                   # 이벤트별 피크/RMS, 리미터 동작
python3 tools/qa/sim.py 5 0,6,12 car,dino casual   # 단계별 봇 승률(렌더링 없이 60 Hz 수동 진행)
python3 tools/qa/flow.py /tmp/flow seoul-yeouido time   # 자유 주행 → WARNING → 컷신 → 3-2-1 → 추격 → 긴장 → 결과 브리핑
python3 tools/qa/training.py /tmp/train   # 첫 START가 훈련장으로 가고 다섯 단계가 입력으로 완료되는지
python3 tools/qa/countdown.py /tmp/cd     # 남은 시간 20초 이하 카운트다운 HUD
python3 tools/qa/cloudsave.py             # Firebase SDK를 가짜 모듈로 바꿔 로그인·병합·저장 검증
python3 tools/qa/mobile_flow.py           # 휴대폰 가로(844x390, 터치): 타이틀, 로비, 훈련, 자유 주행, 경고, 3-2-1, 긴장, 결과 포스터 맞춤
# 헤드리스 QA 스크립트는 모두 ?notitle로 타이틀 인트로를 건너뜁니다.
```

### App Store (iPhone) 및 Google Play (Android) 상용 출시 전 추가 권장 작업
1. **외부 CDN 스크립트 오프라인 내장 (완료):** Three.js r128, GLTFLoader, 후처리 패스, Cannon.js 0.6.2, 정적 Tailwind CSS, 웹폰트, 세계지도가 `vendor/`에 내장되어 비행기 모드에서도 로비부터 주행까지 동작합니다. 위성 타일, 실도로망, 실시간 날씨만 네트워크를 쓰며 실패 시 기존 폴백이 적용됩니다.
2. **가로 모드 고정 설정:** iOS는 Xcode의 `Target → General → Deployment Info`에서 `Landscape Left` / `Landscape Right`만 체크하고, Android는 `android/app/src/main/AndroidManifest.xml`의 메인 액티비티에 `android:screenOrientation="sensorLandscape"`를 지정하세요.
3. **지도·도로 데이터 상용 트래픽 대비:** 대규모 상용 트래픽 발생 시 공용 Overpass API 호출 제한을 피하기 위해 17개 도시의 도로망 JSON을 빌드 시점에 정적 파일(`assets/roads/<city-id>.json`)로 미리 스냅샷해 두면 네트워크 지연 없이 0.01초 만에 실제 도로망이 로드됩니다.

## Round 5 systems

- Input: one action button (Space / red mobile button). Tap = jump, press again at the jump apex = mount skill (white flash window = PERFECT: x1.25 damage for 3 s and 35% cooldown refund). Double-tap a direction = side dash (short i-frame; next side contact with the monster is a SIDE RAM, x1.6). The old left+right chord is gone.
- TrainingRun: gas, steer, jump, apex skill, side dash, dash, then WARNING and a practice monster (bullseye boards, no weapons, slow, no time limit). The end screen sends the player to the globe to pick the first city; later wins fly to a random city.
- MountPick (05g): before every stage the mount is chosen in the city under an orbit camera. CITY_MOUNT_AFFINITY gives the matching mount +1 heart and 40 starting BP. Lobby mount cards are hidden.
- StageFlow: the monster is placed ahead and visible during WARNING while the player keeps driving; the rampage cutscene is 5.4 s with the take-it-down caption; the countdown is a rolling start (speed capped at 38% until GO).
- Items: boxes are spread by road length (scatterRoadSpots). Pickups spin in ItemRoulette and apply when it stops. Boost item only adds BP. Boost pads and jump ramps are spread over the region (one boost pad on the start road).
- WaterAlert: siren and banner when deep water is ahead; super dash and hyper warp skim over water.
- ComicHit words on monster hits; under 12 s a fast rear ram can roll a CRITICAL (x3 or 32% max HP).
- RainFX streaks and lens drops; tyre saturation (sliding past the grip limit on wet, gravel and grass).
- Per-city music: see tools/music/MUSIC_TASK.md; tracks go in assets/music with manifest.json.
- QA: scripts set window.__qaSkipPick to skip MountPick; flow.py and mobile_flow.py exercise it.

## Round 7 changes

- Cities: Seoul Yeouido removed (16 cities); Seoul Gwanghwamun is the first city.
- Stage flow: mount pick, then WARNING (2.2 s) and the rampage cutscene right away, then the countdown. The free-ride cruise is no longer used. Retry goes straight to the rampage.
- Retry bug: `StageFlow.placed` was left true from the previous run, so after a retry the rebuilt monster was never placed or shown. `beginCruise` now resets it.
- Monster motion (05): speed is acceleration-limited (7.5 m/s², 11 when surging, braking 15 m/s²); lane changes go through a lateral speed and acceleration limit (sideways speed at most 30% of forward speed, 6.5 m/s² or 10.5 m/s² when dodging); at junctions the lane offset is re-projected onto the new road so the body does not jump; heading follows the path with a yaw-rate limit.
- Trophy button opens the conquered-city list (`openConquestModal`). Cleared cities stay open for replays (gold knob under the stars); stars and best times only go up. The thank-you card of the ending offers no choices and, after about 9.5 s, reloads to the HERSOFT ident and the title. By then the tour is over: `AfterEnding` (asked every frame on the globe) starts a new one, so START asks the difficulty and plays the opening as on a first run. Best times, trophies and the difficulties cleared stay; cities, stars, parts, story and the trip log start again. An ending cut short (`endingSeen === false`) is offered again first and resets nothing. NEW GAME is in the options behind a yes card.
- "Training" is now "Tutorial" in the UI. The English voice lines still say "training ground".
- `sim.py` accepts `SIM_CITY=<city-id>` to test one city.

## Round 8 and 9: stars, special stages, water

- Cities: Tuscany removed (15 cities).
- Stars per stage: ★ monster down in time, ★★ took less than half your hearts in damage (`app.damageTaken`), ★★★ no heart lost. The rules are listed on the result poster. Best stars per city (`app.cityStars`, localStorage `globerun_stars_v1`, cloud merge = max) show over the thrown lever on the globe, in the city chips and in the trophy list.
- The player's mount is silent during WARNING and the rampage cutscene. More item boxes (80−20e) and faster respawn (7 s + 0.2 s per step, max +3 s).
- Special stages (`src/05i_special_stages.js`, `SpecialStages`):
  - After 4 cleared cities: Ring Rush (`RING_CITY`, Hawaii, 45 s). Fly through golden rings; stars at 35/60/85%. Reward for the next stage: +1 heart at ★★ or better, BP +2 per ring (max 80).
  - After 9 cleared cities: Monster Escape (`BONUS_CITY`, Death Valley, 32 s). The monster follows the player's own trail (breadcrumbs every 4 m) with acceleration limits and a 1.5 s head start; a catch costs a heart. Reward: +1 heart, +40 BP.
  - After the last city: Antarctic final (`FINAL_CITY`, 75 s). The boss is 1.5 times larger with 2.0 times the HP; `FinalBossDirector` breaks armour at 85/50/15% and transforms at 66% (Phase 2) and 33% (Final Form): bigger, faster, more frequent weapons. Winning opens the ending credits. If the player returns to the globe, START launches the final when every city is cleared.
  - State in localStorage `globerun_special_v1` and the cloud save (`special`).
- Water: `WaterSplashFX` sprays droplets and foam rings while driving through water, with a tall burst on entry or landing. The ocean shader has a swell rolling toward the beach with breaking white crests (`uSwell`, `uShoreSide`).
- Road views stay clear: no dust on paved roads, faint car exhaust, no launch wheelspin smoke.

## Round 10

- Leftover Yeouido and Tuscany mentions removed (ending credits, lookup tables).
- Comic hit words are lettering only, and only for blows the player lands.
- `RamCombo` (05e): a clean ram within 3.5 s of the previous one extends the chain; damage ×(1 + 0.15 per link, max ×1.6). Taking a hit or letting the bar run out ends it. Replaces the old `app.hitCombo` bonus.
- Each stage starts with 10 s of free driving (`StageFlow.cruiseDur = 10`), then WARNING and the monster's entrance; the mount is silent during the entrance.
- `TimeUpFX` (06): on time up the scene slows and drains of colour under a TIME UP slam and a falling buzzer for 2.6 s, then the result poster asks "다시 도전하겠습니까?". The poster has two buttons: after a loss ▶ retry and 🌍; after a win ▶ next and 🌍.

## Round 11

- Hit effects without clouds: the white filled 2D starburst is gone (thin spark lines and an outline ring remain); smaller hit words, damage numbers and floating text; the yellow speed cone and lens flare now appear only on super-dash hits; fewer burst particles and a smaller screen flash.
- Bonus stages have no item boxes (only boost pads and jump ramps).
- Ring Rush: big `collected / goal` counter (goal = half the rings). Reaching the goal grants a permanent extra max heart (`SpecialStages.grant('hearts', 1)`); stars at goal, ×1.3 and ×1.6 of the goal.
- Monster Escape: surviving grants a permanent 20% ram damage bonus (`SpecialStages.grant('power', 0.2)`).
- Perks live in `SpecialStages.state.perks` (local and cloud, merged by max). They are applied in `placePlayerOnStartingStreet` and `MountPick.confirm` (hearts) and in the boss hit damage (power), and listed on the mount pick card.

## Round 12: ram recoil, grind combo, difficulty pass

- Ram recoil: a clean ram that starts a chain costs the rammer 0.25 heart (`PhysicsArena.chipHearts`, no invulnerability, no combo reset). Chain links, super-dash hits and ghost (invulnerable) hits are free.
- Grind combo: after a clean ram the mount latches onto the monster while the player keeps the throttle down (`PhysicsArena.grind`, `updateGrind`). Every 0.15 s a tick deals a small hit (3 + 0.6 per tick, scaled by step and the power perk), throws sparks, plays a metal scrape, shakes the camera, vibrates the phone and shows DRRK!. Up to 6 ticks or 1.2 s, then the monster breaks away with a short surge. Normal contact checks pause during the latch and for 1 s after it, so breaking away never counts as a glancing crash.
- `RamCombo` now counts hits (rams and grind ticks, shown as `N HIT COMBO`) separately from chain links (which set the damage multiplier). Window 3.8 s. Clean-hit cooldown 2.0 s → 1.6 s.
- Ring Rush: goal 36% of the rings (was 50%), rings sit closer to the lane centre and the pickup radius is a little larger.
- Antarctic final: boss HP ×2.0 (was ×2.1).
- QA: `tools/qa/bonus_sim.py RUNS rings|escape [mounts] [skill]` drives the bonus stages with a bot; `SIM_CITY=final tools/qa/sim.py` runs the final.
- Bot results after tuning (casual bot unless noted, several runs per cell): regular stages step 0 / 6 / 12 won 75% / 33% / 33% (expert bot at steps 6 and 12: 75%); Ring Rush 24 to 40 rings with goal 32 (about half reach it); Monster Escape survived 6/6 with 0 to 2 catches; final won 2/6 at ×2.1 and 5/6 at ×1.95 without perks.

## Performance meter

- Add `?fps` to the URL for an on-screen meter (`PerfHUD`, 06): FPS, 1% low, CPU time per frame and the render share, draw calls, triangles, graphics tier, canvas size and pixel ratio. Combine with `?gfx=high|medium|low` to compare tiers (phones default to medium).
- Baseline (Seoul chase, medium tier): about 3,900 draw calls and 190k triangles per frame; game logic about 1 ms per frame.

## Skill chord

- The mount skill is cast with ◀ and ▶ held together plus 🔴 (keyboard: ← → + SPACE; the old E shortcut is removed). Holding both arrows cancels steering, so jumping while turning never fires the skill by accident. Cast at the top of a jump (|vy| ≤ 1.6) it is a PERFECT.
- A thumb resting on the seam between ◀ and ▶ (within 20 px) presses both.
- The separate skill circle above the arrows is gone; a small badge on the red button shows the skill icon, cooldown and `◀▶+`.
- Pressing 🔴 again at the top of a jump no longer fires the skill (bike double jump unchanged).
- A side dash double tap during its cooldown (or below 6 m/s) plays a short dry click instead of doing nothing.

## Android app (Capacitor 9)

- `android/` is the Capacitor project (package `com.hersoft.globerun`, minSdk 26, targetSdk 36, compileSdk 37). The game files are bundled in the APK (`npm run build:www` copies index.html, vendor, assets, icons into `www/`, then `npx cap sync android`). The Capacitor CLI needs Node 24 or newer.
- `MainActivity`: landscape only, system bars hidden (swipe to peek), screen kept on, drawing into the display cutout, audio allowed before the first tap.
- Web side (06, `initNativeShell`): Android back button opens or closes the pause menu (on the globe it minimizes the app); leaving the app pauses the run and suspends audio. The service worker is not registered inside the app.
- Icons and splash come from `icons/icon-512.png` via `python3 tools/android/make_icons.py`.
- `.github/workflows/android.yml` builds a debug-signed APK on every push to main and publishes it as the `android-latest` pre-release (`GlobeRun.apk`). The debug key in `android/app/debug.keystore` is committed on purpose so each test build installs over the previous one; the Play upload key will be separate and kept out of the repository. `.github/workflows/android-release.yml` builds the signed AAB with the Play upload key on every push to main and uploads it to a Play testing track with `tools/android/play_publish.py` (setup in `docs/store/PLAY_STORE_LISTING.md` section 7).
- Touch layout for screens that are not short (tablets, foldables, 4:3 phones): pads at the bottom edge, minimap above the steering pad, speed card at the bottom centre, smaller boss card and HP panel below 1000 px (HP panel smaller again below 820 px). The tutorial card drops below the top HUD on screens up to 1180 px wide and sits under the timer on short screens. Checked with no overlaps at 780x590, 850x640, 960x600, 1024x768, 1106x835, 1180x820, 915x412 and 800x360.

## Performance: static batching

- `StaticBatcher` (05j) runs at the end of `buildCityOpenWorld`. Scenery built before the player, boss, traffic and items are placed is merged into one mesh per material per 240 m cell (direct meshes plus the leaf meshes of unreferenced static groups). Materials with identical settings are shared first.
- Left as they are: anything referenced from `world.*` (objects and materials, e.g. `world.asphaltMaterial` that the weather tunes), hidden, instanced, shader, morph or skinned meshes, meshes with children, transparent or polygon-offset materials (their back-to-front sorting decides overlaps). Road layers without depth writes are merged but keep their own material object, because the material id decides which layer ends on top.
- `?nobatch` turns it off for comparison. Seoul chase: 3,756 to 1,064 draw calls per frame, render CPU 33.7 to 12.1 ms in software rendering. Same-frame screenshots before and after merging are pixel identical in Seoul and Busan; in Paris only overlapping road paint pieces of the same material swap order.
- HUD: the boost bar and the speed and time readouts touch the DOM only when their value changes; the minimap redraws 20 times a second.

## One-button HUD and tutorial v2

- One action button on phones and PC: tap 🔴 (or SPACE) = jump, double-tap and hold = dash, with ◀▶ (← →) held = skill. The ⚡ and ▼ buttons are gone. The ring around the red button is the boost gauge (orange below 30 BP, blue when a dash is ready, flashing yellow when full); the skill badge sits on the button. On PC the button is shown too and can be clicked.
- Minimal HUD everywhere: hearts only top right, bare `km/h` number top left with a small minimap under it, no monster card, no speed card, no rider badge. Camera and sound moved into the pause menu (`optCamBtn`).
- Monster HP over the monster: a slanted fighting-game bar, yellow for HP left, a red chunk for damage just taken that holds for about half a second and drains, a white flash on each hit. No name, distance or numbers.
- No sign board or text cue over the boost pad.
- Tutorial: a one-line cue under the timer. Steering, jump, skill, side dash and dash each run twice: guided, then "now on your own" (the cue fades out). Short texts; no "practice" wording and no target dressing on the monster. New voice keys `tut_skill2`, `tut_side`, `tut_dash2`, `tut_solo`, `tut_monster` (and a new `tut_welcome` text) are listed in `tools/voice/VOICE_TASK_TUTORIAL.md` for Gemini TTS; until recorded they stay silent or fall back to older clips.

- Mount pick screen made compact: no city-match line (the ★ on the chip stays), bars without numbers or hearts, smaller title, card, arrows, chips and button.
- Mount pick: no ★ city-match marks at all.
- Victory: the combo prompt is cleared on the takedown (it used to stay over the replay); the replay's MISSION COMPLETE title was invisible (broken gradient class) and is now solid gold.
- No hit-stop on collisions (the 40 to 280 ms freeze is gone); the final boss's transformation keeps its pause.
- First-hit stall: shaders for pooled effects (spark flares) were compiled on the first ram. `warmUpShaders()` compiles the whole scene when the chase starts.
- Grind combo toned down: 5 ticks max, 2 + 0.4 per tick damage (was 6 ticks, 3 + 0.6).
- Driving: normal top speed is 90% of `maxKmh` (`CRUISE_SPEED_MULT`), so dash and super dash feel like another gear. Holding a direction bleeds up to 16% of the target speed over about 0.75 s, and a long hard turn above half speed tips the mount into a drift (BP charge, mini-turbo on release). Auto gas still spools up from 0 along the throttle-hold curve.
- Difficulty curve: monster HP x0.88 to x1.05 and speed x0.85 to x0.97 from the first to the last city (was x0.95 to x1.05 and x0.89 to x0.98), to match the slower cruise. Casual bot on the first city: 6/8 wins, mostly clutch.

## Audio: noise fix and refreshing music plan

- The music's `playbackRate` is no longer changed while it plays (the last-20-seconds speed-up re-set it every frame, and Android WebView crackles on each change); city tracks play at their own pitch.
- Less hiss: wind and breeze beds capped low, the periodic gust, aero-shimmer and leaf-rustle noise bursts removed, city ambience and rain halved, tarmac grit only on real slides. Long-turn corner drifts no longer trigger the tyre squeal or skid loop.
- No city uses the industrial-metal track any more except the Antarctic final.
- `assets/music/manifest.json` lookup: city id, then region key (`asia_neon`, `euro_grand`, `coastal_festival`, `americas_rush`, `mideast_oasis`), then `default`. `tools/music/MUSIC_TASK.md` asks Gemini/Lyria for six bright tracks for those keys.

### Full QA sweep (phone, tablet, PC)

`python3 tools/qa/full_sweep.py phone|tablet|pc` plays the whole game in a headless browser: gate, globe, tutorial skip, mount pick, cruise, warning, rampage, countdown, chase, pause and camera toggle, win by ram, replay and poster, time-up, retry, hearts at zero, trophy, and the bonus stages (rings, escape, Antarctic final). It records page and console errors and checks every visible HUD element for overlaps and buttons cut off by the screen edge. Screens and `report.json` go to `/tmp/sweep_<kind>/`.

Fixes from the first sweep:
- The live weather pill overlapped the timer. It is removed from the in-game HUD: the live time and weather already show in the scene itself.
- On short phones the pause menu ran past the bottom edge, which hid the exit button. The panel now scrolls inside the screen and switches to two columns, with the three action buttons in one row.
- A "HIT COMBO" label could linger onto the TIME UP screen. The combo prompt now shows only during the chase phases, and the combo resets on time-up, on hearts at zero and at every new run.

All three sweeps now pass every check with no errors and no overlaps.

### Lyria BGM check (22 tracks)
- All 16 cities plus the training stage have their own track. The six shared tracks (default and five regional) are fallbacks. Antarctica keeps the embedded combat BGM.
- Every file is 44.1 kHz stereo at 192 kbps, 92 to 114 s long, about 52 MB in total. Loop seams are smooth; default.mp3 has a slight jump but is only a fallback now.
- Fix: the manifest loads in the background, so a city picked before it arrived stayed on the embedded track. The current city's music is now applied again as soon as the manifest arrives.

### 충돌의 물리: 소리와 이펙트 (2026-12-25)
충돌 하나는 `Impact.of`가 한 번 계산하고, 소리와 화면 효과가 모두 그 값을 씁니다. 호출부는 `Impact.hit({ vn, vt, m1, m2, a, b, ... })`에 법선 방향 접근 속도, 미끄러지는 속도, 두 질량(자전거가 1, 벽은 m2 없음), 두 재질(`metal`, `soft`, `stone`, `wood`, `light`)을 넘깁니다.

| 물리량 | 뜻 | 소리 | 화면 |
| --- | --- | --- | --- |
| 에너지 E = μ·vn²/2 (μ는 환산 질량) | 얼마나 센 충돌인가 | 전체 음량, 길이 | 불꽃과 파편의 양, 카메라 흔들림과 히트스톱 단계 |
| 충격량 J = μ·vn | 무게감 | 저음 '쿵'의 양. 크면 길고 낮은 `imp_slam` | 먼지와 지면 충격파 |
| 접근 속도 vn | 접촉이 얼마나 단단한가 | 느리면 둔한 '쿵', 빠르면 금속이 밝게 울림 (`imp_metal`의 로우패스) | 불꽃의 속도와 온도 |
| E − `E_YIELD` | 철판이 버티는 한계를 넘은 에너지 | 찌그러지는 소리 `imp_crumple`. 깊을수록 크고 낮고 길게, 접촉보다 늦게 | 떨어져 나가는 철판 조각 수 |
| E − `E_BREAK` | 유리와 장식이 깨지는 한계 | 파편 `imp_debris` | |
| 미끄러지는 속도 vt | 스치는 충돌 | 얇은 금속 긁힘 | 불꽃이 벽을 따라 흐름 |
| 큰 쪽 질량 | 물체의 크기 | 저음의 높이 (무거울수록 낮게) | |
| 재질 | 무엇이 부딪혔나 | 철끼리는 울림, 나무는 `imp_wood`, 차체 없는 몸(하마, 공룡)은 `imp_soft`만 | 불꽃은 철에서만 |
| 거리 | 멀리서 난 충돌 | 작게, 고음이 먼저 줄고, 소리 속도만큼 늦게 | |

- 소리 재료(`imp_*`, `crash_ko_*`)는 `scripts/prepare-crash.py`가 녹음에서 만듭니다. 합성음은 쓰지 않습니다. Pixabay 원본은 라이선스 때문에 저장소에 없습니다.
- 물리 값을 모르는 호출부는 `playHeavyMetalCrash(세기)`를 그대로 쓰면 세기를 접근 속도로 바꿔 같은 경로로 재생합니다.
- 깨끗한 들이받기는 두 차가 같은 방향으로 달려 접근 속도가 작아도 16 m/s 이상으로 치고 도움닫기 몫(1.5배)을 더합니다. 슈퍼 대시, 크리티컬, 콤보는 `boost`로 더해집니다.
- 한 충돌이 한 프레임에 두 번 보고되면(충돌 + 피드백) 첫 번째만 소리가 납니다. 벽처럼 계속 닿는 충돌은 `key`와 `gap`으로 간격을 둡니다.
- 확인 방법: `tools/qa/unit/audio.cjs`와 `feel.cjs`의 충돌 테스트가 "느리면 쿵, 빠르면 울림, 깊으면 찌그러짐, 무거우면 낮게"를 검사합니다.

### People, monster motion and hits (2026-12)
- **People** (`PedFactory`, `PedWalk`, `PedDodge` in 05c): limbs have knees, ankles and elbows. `PedFactory._foot` gives the ankle's path over a stride and `_leg` solves the joints from it, so a standing foot stays on its spot of ground; the stride and cadence come from the real speed. `PedWalk` walks each person toward a spot a step ahead on the sidewalk graph, round the nearest corner at a junction (they used to jump to the next street's sidewalk), with short stops, a look at a ride passing close and a shaken fist after a near miss. The people in the opening scene are the same people and run from the monster (`fleeRampage`). Their shapes are shared: pass `PedFactory.shared()` as borrowed when some of them are retired.
- **Monster motion**: the yaw is a damped spring with a limited rate and push (99th percentile of the angular acceleration in a chase: 251 rad/s² before, 21 now). `BossLife.animate` leans, pitches and heaves the body from the real accelerations and the distance covered, with potholes now and then.
- **`BodySkin`** (04) is the shader on every sculpted monster but the Titan, and on the player's rides: a small flex (the upper body trails, the tail follows a bend), a ripple from the point of a hit, and torn paint where the `aWear` attribute says so. Parts laid over the skin follow it with `BodySkin.offset` (the monster's face does).
- **Dents**: `CrumpleEngine._dent` pushes in the panel nearest the contact along the direction of the hit, with folds and a raised lip, to at most `MAX` of the body length; pass the direction to `deformVehicle`. `repair(group, k)` hammers it out.
- **The ride's own damage** (`RideDamage` in 05y): every knock dents the car or the bike, throws paint flecks and shakes it. It never touches hearts: those rules are unchanged (0.25 for the first ram of a chain). A heart item mends half of it, a new run all of it.
- **Shake** (`ImpactFeel`): laid on just before drawing and taken off right after (`update` / `restore` in `presentFrame`), so game code never sees it. `FeelFX.vibrate` keeps the strongest buzz of a moment.
- **Scrap** (`FXPool.spawnMetalDebris`, last argument: the way it is thrown) bounces and lies on the road for a second or two. **Sound**: see 4.3.1. A layer of folding sheet metal and clinking scrap was tried on top and taken out again (owner, 2026-12-25).

### Music playback and remaster (2026-12)
- The city is picked and the track list usually arrives before the first touch creates the music player, so `_initGeminiLyriaBgmAndVoices` applies the picked city's track itself. Until 2026-12-25 it did not: after every launch the first city played the embedded stand-in, about 10 dB louder than the tracks.
- `SoundStudio.setAway` stops all sound while the page is hidden or the app is in the background, and `unlock` cannot wake it there.
- The race music and the ending theme play through a music deck (`SoundStudio._makeMusicDeck`), not an `<audio loop>`: the track is fetched and decoded when it is first played and loops from the buffer sample for sample. The `<audio>` loop stopped for about 0.1 s at every wrap and a city change cut to about 0.6 s of silence (`tools/qa/music_loop.py` measures both: main 108 ms and 611 ms, now none). A new track fades in over the old one (1.6 s, equal power), and the old one plays on while the new one loads; pausing fades out in 0.25 s and resuming fades in. Only the playing track is held (two during a crossfade). A file that cannot be decoded plays through the `<audio>` element instead. The deck keeps the `<audio>` interface the music code uses (`src`, `volume`, `paused`, `play`, `pause`, `currentTime`), so the rest of `SoundStudio` did not change.
- **A source's `ended` event is only certain while something holds the source.** Chrome collects a finished source that nothing refers to before it dispatches `ended` if the page is busy at that moment (measured: 40 of 40 lost with the page blocked for 0.6 s, 0 of 40 when the source was held). A city loads under the music crossfade, so the old track's end was lost there about every other session; the deck now holds a voice that is fading out (`leaving`) until it has ended. `tools/qa/leak_cycles.py` counted playing sources by that event alone and reported one more source after a city stage with nothing playing; it now holds every started source until it ends and prints where any source still playing was started.
- `tools/music/remaster.py` rebuilds every track from the originals at commit 26977de: the loop seam crossfaded (12 ms), each city track moved part of the way (at most 2.5 dB) toward the median spectrum of all of them, -16 LUFS with a -1 dBTP limiter, Opus 160 kbps and MP3 192 kbps. Every filter runs on the loop as a ring, so the seam stays continuous.
- The Antarctic final and the ending were 24 kHz, 40 kbps embedded clips that faded out and in at their loop point. They are rebuilt as `antarctica-final` and `ending` in the manifest: loop on the 8 s phrase grid (32 s and 24 s), the fade at the seam replaced with the same bar of an earlier phrase, 48 kHz, declipped, the lost top octave regenerated with a harmonic exciter (6 dB under the city tracks), the 2.5 to 7 kHz glare taken down 6 dB. The embedded clips stay as the offline fallback. A manifest entry may carry `gain`: the ending keeps the louder level it was mixed at (`gain: 1.55`).
- Sound effect variants picked at random (`SfxBank.pick`) are trimmed to their family's median loudness (`SFX_VARIANT_TRIM_DB`, measured by `tools/music/sfx_levels.py`): they were peak-normalised and differed by up to 4.7 dB.

### UI system (one look across every screen)
- Menus and results: wood frame (`wood-panel`) with dark wood slots (`wood-subslot`) inside. In-play overlays (tutorial pill, cruise banner) stay as light dark-glass so the road stays visible.
- Buttons: green (`luxury-start-btn`) = go or continue (START, 출격, play, 계속하기); gold = secondary (restart, globe, close).
- One display font, Russo One with Black Han Sans for Korean. The serif Cinzel is gone.
- Static labels carry `data-ko` / `data-en` and switch with the language; the pause menu and result card no longer mix English labels into Korean mode.
- Touch first: the monster intro has a real SKIP button, and the `[SPACE]` hint shows only on PC (`.kb-only`).
- Result card: on landscape phones it splits into two columns (title left, details right), so it no longer shrinks to about 70% and the small text stays readable. Bonus stages label their score "결과" and hide the time-based BEST row.

### Globe touch rotation
- Root cause of the sluggish globe on phones: `body` ended up with `touch-action: manipulation`, so the browser claimed a swipe for panning and sent `pointercancel` after the first move. Only a few pixels of each swipe reached the globe. `#viewport3D` and its canvas now use `touch-action: none`.
- `GlobeSpin`: the drag scale comes from the globe's on-screen radius (a swipe across the globe turns it about 180°), it follows the finger almost 1:1, a flick keeps spinning and slows smoothly (capped at about half a turn), a finger that stops before lifting does not fling, `pointercancel` ends the drag cleanly, and the idle spin waits 2.5 s after you let go.

### First run (src/05k_first_run.js)
Until the first city is conquered:
- The chase is softer: monster HP x0.78, speed x0.92, dodges x0.75, slower moves and weapons, 30% less traffic. Measured with `sim.py 6 0 <all mounts> casual`: first-city wins went from about half to 29/30. Novice bot: about 1/3.
- Last stand: the first time the hearts run out in a run, the player gets one heart back with a big "한 번 더!" call (once per run).
- The first win shows a full-screen "첫 도시 정복!" celebration with confetti over the result card.
`StageDifficulty.current()` and the traffic setup pass through `FirstRun.soften()`, which does nothing once any city is cleared.

### Star garage (src/05l_parts.js)
- Stars from every city, bonus stage and the final (`app.cityStars`, max 57) buy parts. Spent stars are worked out from the owned levels, so cloud merges keep the higher level of each part. Within a tour bought parts are never refunded or taken back (owner decision): if two devices spent the same stars, both parts stay and the balance stays at zero until earned stars catch up.
- **Every part belongs to the ride it was bought for** (owner, 2026-12): it works, shows and is paid for on that ride alone. `Parts.state` holds levels by slot, then by ride (`Parts.lv(slot, ride)`); the garage buys for the ride on its turntable. All 57 stars fit out one ride fully (33) and most of a second. Saves from before (one level worn by every ride, save version 1) go to the ride whose core was built up the most, the car if none was (`SaveStore.partsByMount`, the same for the cloud copy).
- Three slots, three levels each (2/3/4 stars): engine (top speed +4%, acceleration +8%, boost charge +15%), body (damage -15%, max hearts +1, +0.5 s invulnerability), ram (monster damage +10%, combo window +30%, +25% from the 3rd combo hit).
- Mount cores, two levels each (2/4 stars), change the mount's skill: Nitro Ram longer / cooldown refund on a monster hit; Ghost Weave 4.5 s / boost per car phased; Sky Leap 7 s cooldown / landing shockwave; Bulldozer 4 s / wall slam x2; Dino Roar 2.2 s stun / wider roar and +25% damage on a stunned monster.
- **Parts are bolted to the ride** (owner, 2026-12: nothing hangs in the air). `Parts.MOUNTING` says where each ride carries what. Armor and guards are plates shaped by the body under them (`Parts._panel`: a grid of rays onto the sculpt, lifted a few centimetres, the rim sunk in); boosters, the ram and the core stand on brackets that start inside the body; on the hippo the boosters sit on its own turbines. The bike has no body to lie on, so it wears bike parts (`_fitBike`): a plate in the frame, guards over the wheels, a rear rack with the boosters, the ram on two arms from the front axle. `tools/qa/parts_fit.py` checks that every mesh of every kit touches the ride or a part that does.
- The shop (globe screen, ⭐ button) has a turntable preview with its own small renderer.

### Bonus stages and story
- Three bonus stages: Ring Rush after 3 cities, Monster Grand Prix after 7, the Titan escape after 11. The escape monster is now the Cryo Titan (final boss model).
- Grand Prix (src/05o_grand_prix.js): a 2 km Catmull-Rom circuit (`gpCenterline()`), barriers and curbs as instanced meshes, start gantry with lights synced to the countdown, grandstands. Five beaten monsters race on the line with corner speed limits, lane picking and a mild rubber band. Barriers push the car back after physics (`GrandPrix.afterPhysics`), hard contact costs hearts (see Hearts everywhere they are shown). Stars: 3rd = 1, 2nd = 2, win = 3.
- Story "The Cryo Core": script in `tools/story/story_lines.py`, exported to `src/05m_story_data.js` by `tools/story/export_js.py`, played by `Story` (src/05n_story_player.js) once per save at the opening, before each bonus, after the escape, before the final and before the credits. Art goes in `assets/story/<id>.webp`, voice in `assets/voice/story_<id>_0.mp3`; until they exist a painted card is shown. Gemini brief: `tools/story/GEMINI_STORY_TASK.md`.

### Story art and voice (from Gemini)
- 20 panels in `tools/story/art/*.png` (1920x1080 sources, plus three character sheets) are shipped as `assets/story/<id>.webp` (1600x900, quality 80, 2.7 MB in total). Re-export after replacing a PNG.
- 20 voice clips `assets/voice/story_<id>_0.mp3` (narrator Charon, Echo Kore, Titan Fenrir), with manifest entries; all existing voice keys unchanged.
- `op5` (why all fifteen shards) is spoken over op4's picture (`art` in the script) and has no clip yet: it stays on screen as long as it takes to read. Record it with `python tools/story/story_voice.py --only op5`, then add the mp3 and its manifest entry.
- The hero mascot was redesigned as an original sky-blue fennec-fox racer with goggles and a scarf (src/03_textures_globe_mascots.js) to avoid resembling an existing character.
- On short screens the story subtitle box is smaller so it covers less of the art.
- Matching the art: the sports car is racing red (0xdc2626, was rose 0xf43f5e), and the Cryo Titan model has an ice crown of crystals and a glowing hexagonal core in the chest (theme `antarctic_titan` in `buildBoss3D`, so the final and the escape both show it).

### Controls v3: one gauge, dodge roll, monster kit
- **One gauge (BP).** Chase actions fill it:
  - monster ram +20 (+25 in a combo)
  - tailing within 15 m: +4/s
  - perfect dodge +25 back
  - shot dodged by a jump: +15
  - ramp +6
  - Grand Prix: overtaking +20, drafting +4/s
  - passive trickle 1.2/s (3.4 drifting)
  - a lost heart costs 10.
- **Skill = dash on a full gauge.** `activateDashSurge` at 100 BP runs the super dash plus `MountSkills.activate()`. The ◀▶ chord and skill cooldowns are gone.
  - Car skill is now Nitro Tow: it hooks a monster ahead, which runs at 0.55× speed (`b.towT`), and rams deal 1.5×.
  - Horse skill is now Sky Strike: a high leap whose landing shockwave stuns the monster.
- **Dodge roll.** Double-tap a direction (`MountSkills.dodge`). It costs 10 BP and gives 0.4 s of immunity to shots, bubbles, sonic rings, bananas, oil and charges.
  - An attack passing through the roll is a perfect dodge (`onDodged`): 0.25 s slow motion, a gold flash, +25 BP, and a 1 s monster stun. No text is shown.
  - The old side dash and side ram are removed.
  - Shots get a 0.6 s wind-up tell (sparks plus chirp) so the roll can be timed.
- **Tutorial.** The skill step is replaced by a dodge step. The practice monster starts with a full gauge and the callout "게이지 MAX면 대시로 기술". The voice key `tut_dodge` has no clip yet; it needs a Gemini recording.
- **Monster kit (src/05p_monster_kit.js).**
  - Types: assault, speed, armor, trickster, each with its own HP, speed and weapon cadence.
  - Small fast monsters: Tokyo, Dubai, Sydney.
  - Specials: bubble, sonic, banana, oil.
  - Assault charge: a red aim line, then a lunge. A miss stuns the monster for 2 s.
  - Terrain: desert sandstorms; coast, where amphibious monsters are faster near water; river, where bridges slow the monster.
  - Monster damage scales 1 + step/28.
- **Garage.** It moved out of the top bar.
  - 🔧 정비소 button beside START, which glows when a part is affordable.
  - One-time pointer bubble.
  - Garage button on the result poster.
  - Part levels and a 파츠 강화 button on the mount info row.
- **Grand Prix.**
  - Rivals appear as coloured dots on the minimap.
  - Rivals got faster corners, nitro bursts, shoves when side by side, and tighter rubber banding.
  - Wall hits now cost 30% of your speed.
  - The HUD shows the gap to the car ahead or behind.
- **Balance** (`sim.py 3 4,10 car casual`, five cities): 17/30 wins.
  - The bot now dodges and only uses the skill on a full gauge.
  - Busan is still the hardest, mostly from traffic hits.

## Passport, records and trophies (`05z_passport.js`)
- Best times are kept per city, mount and difficulty: `city__mount` for Normal (the old key), `city__mount__easy|hard` otherwise.
- `PaceBook` samples the monster's HP once a second; a new best keeps its curve (localStorage `globerun_pace_v1`, local only, 140 newest), and replays show the HP gap to it under the timer. A ghost car was left out on purpose: the monster roams differently every run, so the route of the best run says little.
- `Trophies`: 16 fixed trophies, kept through new tours and merged as a union in the cloud save. Progress from before trophies existed is awarded quietly at start-up (`catchUp`).
- `Passport`: the trophy button opens it. Cities and monsters (thumbnails and a turnable 3D view drawn by a small renderer that closes with the passport; unconquered monsters are silhouettes), the city event, the best ride, records per difficulty, and the trophy list.
- NEW TOUR+ (a second tour with the parts and stars kept) was removed in 2026-12: the tour after the ending always starts from nothing. A save still in such a tour keeps its stars under `cityStars['carry-tour']` until that tour ends.
- The passport keeps "Watch the ending again" once the tour was ever finished (`GameMode.everCleared`), shows the best time of a city that is not conquered yet in this tour, and a replayed ending changes nothing in the tour being played.
- Options: "next city automatically" (`globerun_autofly`). The start road is chosen to face the city's signature landmark.


## Busan bay and the shark's run round it (`05zb_sea_run.js`)
- Busan's city def has `bay: { cx, rx, rz }`: a half-ellipse cut into the shore between the south-west dead end and the diagonal road. `world.bay` holds it at runtime; `bayInner` / `inBay` test points. `queryEnvironmentAt` gives the bay the same depth profile as the sea, and its mouth is kept deep so it cannot be waded. `bakeWaterShores` bakes the bay into the shore masks and ground hole; the beach strip and the piers skip it. No road crosses it (`bay_no_roads` in the QA).
- Only the hippo swims it. A row of orange and white buoys marks the short way across (`SeaRun.lanePts`, about half the 1.3 km road round), also drawn dashed on the minimap.
- `SeaRun` sets where the shark's road navigation heads; it never moves the shark itself. About 5 s into the chase the shark makes for the nearer side of the bay, then runs round to the other side with a yellow flag there (minimap dot). It gives up after 35 s (a full directed run made the car lose most Busan chases) and roams as usual; badly hurt (HP ≤ 55%) with 20 s left it tries once more.
- It steers with `BossNav._field(goal)` like every other chase (see "Monster road navigation").
- Hints: the passport's Busan entry, the lobby tip and the mount-pick event line. QA: `tools/qa/sea_run.py` (19 checks); `sim.py` reports `seaRuns`. Busan step-5 sims, N=8: car 6/8 (7/8 before), hippo 8/8 in 27.2 s (31.6 s before).

## Words and tone of the game text (`tools/qa/text_terms.py`)
One word per thing, in every screen, tooltip and subtitle:

| Thing | Korean | English | Not used |
| --- | --- | --- | --- |
| a city's monster | 몬스터 | monster | 괴물, 빌런, 보스 (the Titan is 타이탄) |
| the dash | 대시 | dash | 대쉬 |
| the dash meter | 게이지 | gauge | BP, 부스트 포인트 |
| a ride's move | 기술 | skill | 스킬 |
| the side roll | 구르기 | roll | 측면 대시 |
| garage items | 부품 | parts | 파츠 |
| attack markers | 빨간 원, 빨간 선 | red circle, red line | 붉은 |

- Echo, tips, tooltips and cards speak in 해요체 (no 합니다체). Short shouts on the HUD stay as they are (들이받아!, 쿵!), mission banners keep their 하라 form (몬스터를 쫓아가 박살내라!), and story narration and the Titan keep their own voice.
- Result stamps: Korean 미션 성공! / 시간 초과! / K.O., English MISSION COMPLETE / TIME UP / K.O. A run that ends with no hearts reads 대파 for the car and bike and 탈진 for the hippo and dino.
- The voice clips are English; `assets/voice/manifest.json` holds the Korean subtitles (source lines in `tools/voice/lines.py`), so subtitles can be reworded without new recordings.
- `python3 tools/qa/text_terms.py` scans the string literals of `src/` and the subtitles for the words in the last column and for em dashes, and exits 1 when it finds one.
- Names: the page title, the web manifest and the store listing all say `GlobeRun: Monster Chase Racing`.

## Ride balance (`MOUNTS[*].ramMult`)
Measured with `sim.py` on the casual bot, Normal, step 6, parts level 1, two chases in each of the 15 cities per ride (`SIM_CITY`, `SIM_ROWS=1` prints one line per chase):

| Ride | Before | After |
| --- | --- | --- |
| Car | 12/30 (22/55 with the step 0/6/12 runs) | 17/30 |
| Bike | 14/30 | unchanged |
| Hippo | 24/30 (44/55) | 18/30 |
| Dino | 18/30 | unchanged |

- The hippo's edge was not its hit strength but how long it stays on the monster: five hearts, no slowdown when hit, none off the road, and the bulldozer charge. The car, the starter ride, lost the most time to hits and grass.
- `ramMult` scales ram damage per ride: car 1.10, hippo 0.85 (0.92 left the hippo at 27/30). Bike and dino stay at 1.
- One chase is noisy (a rerun of Shanghai went from 1/8 to 5/6), so judge a ride on 30 chases or more and a single city on far more than 8.
- Other checks from the same pass (run before the `ramMult` change), 5 chases a cell: casual Normal without parts 18/20, 9/20, 5/20 at steps 0, 6, 12; with parts (level 1 at step 6, level 2 at step 12) 13/20 and 10/20; novice on Easy 9/10 at step 0 and 3/10 at step 6; expert on Hard at step 12 with full parts 4/10. The bot does not jump over attacks, so people do better than these numbers.

### One weakness each (2026-12-23)
The other three rides beat the car, the ride everyone starts with, so each now pays for its strength with one weakness that fits it. The pick screen and the lobby card name it (`MOUNT_SKILLS.weakKo`, `weakEn`).

| Ride | Weakness | Value | Step 6 before | Step 6 after | Step 12 after |
| --- | --- | --- | --- | --- | --- |
| Car | crawls on grass (as before) | `offroadMult` 0.72 | 26/45 | unchanged | 22/45 |
| Bike | few hearts | `maxHearts` 3 to 2 | 29/45 | 20/45 | 27/45 |
| Hippo | heavy: slow off the mark, turns wide | `accel` 3.85 to 3.10, `turnRate` 2.82 to 2.55 | 32/45 | 25/45 | 24/45 |
| Dino | soon out of breath: its gauge fills slowly | `gaugeMult` 0.55 | 36/45 | 24/45 | 30/45 |

Casual bot, Normal, three chases in each of the 15 cities, parts level 1 at step 6 and 2 at step 12. Both steps after: car 53%, bike 52%, hippo 54%, dino 60%. The bike at step 0 without parts: 41/45. The final duel is a separate matter: the bike wins 1 of 20 there with two hearts and with three (car 4 of 10). `gaugeMult` applies to the slow trickle and to what the chase earns (`MountSkills.gain`), not to pickups. Tried for the bike and dropped: reeling longer from hits (31/45, no change), softer rams at 0.86 (29/45, no change), and two hearts with softer rams (20/45 and 23/45, more than needed).

### MAX dash 10% slower (owner, 2026-12)
`superBoostKmh` is 308 / 281 / 284 / 295 for car, bike, hippo and dino (was 342 / 312 / 316 / 328), after a tester found the dash too fast to steer. The plain dash and the warp from an item box are unchanged.

### What the ride pick and the lobby say (2026-12)
On a phone held sideways the ride pick hid what the MAX dash does. The bars now stand in two columns there, so the card has room for it. The ride that suits the city (one more heart, a fuller gauge) has a star on its chip and a badge by its name. The shard counter in the lobby carries the word 여권 / PASSPORT, because nothing said that it opens it.

## Campaign: story radio, chapters, journey recap (`05zc_campaign.js`, `05r_tour_story.js`)
- **Story radio.** `TourStory` keeps the lines that have not been shown in a saved queue (`globerun_tourstory_v1`). A line plays on the globe or, when the game flies straight on, over the flight (`StageTransit.begin` calls `TourStory.onFlight()`, drops the stock flight line and holds the flight for at least 5.2 s). It used to play on the globe only, with one slot, so automatic flights lost the Titan's lines at 5, 9 and 14.
- **Saved when it ends.** A bonus stage is marked done in `BonusRunner.finish` (was on entry); a story scene is marked seen in `Story.end` (was at the start); the bonus result card follows the auto-flight option.
- **Hard trophy** goes by the tour's lowest difficulty (`GameMode.state.tourMin`), like the ending card.
- **City events** start at 55% of the time left or once the monster is down to 60% HP (6 s into the chase at the earliest), so a quick win still meets the city's scene.
- **Counter.** Rolling through an attack opens a 3 s window in which the next ram does 1.5 times the damage (`MountSkills.counterT`), the same rule as the final battle's opening hits, which keep their own bonus.
- **Final battle advice.** `ResultBrief.tip` has its own lines for the final (the shown attacks, the opening after a missed charge, ice, saving the dash).
- **Chapters.** `Chapter.update` runs on the globe: after the opening story frost covers it, each city set free thaws a circle round it, and the rest melts once the final is won (see Globe frost).
- **Journey.** `Journey` (`globerun_journey_v1`, this device only) logs the order of conquests, wins per ride, losses per city, rams and time on the road; it resets with a new tour. `JourneyRecap.play` shows it between the ending scene and the credits: flags in the order they were won, the city it began in, and up to seven lines. Saves from before the log use the globe's order and leave out what was not counted.
- **Ending tour.** `EndingTour.play` runs after the ending scene and before the recap card, in its own loop mode (`endingTour`). `picks()` chooses three or four cities of this tour: where it began, the one lost most (2 or more losses), the closest win (`Journey.s.clutch`, whatever the margin), the last, and the middle of the trip when there are too few. For each it fades to black with the city's name and the reason, builds the city on a clear day (`forceWeather: 'clear'` on a copy of the city), hides the monster and the item boxes and puts the ride that won the city (`Journey.s.rides`) on a road about 70 m from the main landmark (`world.landmarkSpots[0]`). For 7 s the ride drives down the streets: `_route()` follows the straightest dry road for about 500 m, and `_ride()` runs it up to `VMAX` (34 m/s, about 120 km/h) with turning wheels, a hop every two or three seconds and exhaust puffs. `_camAt()` frames each city differently in turn: low by the front wheel swinging round behind, alongside at wheel height, or up the road ahead looking back and craning up. With no road to run on, the camera swings round the parked ride. A city that fails to build in 25 s is skipped; SKIP ends the tour. Each city has one title (its name on black, then the tag in the corner): when a clip of the win exists (see below) it fades in over the end of the drive under the same tag (`_endShot`), then the next city's black card follows.
- **Win clips.** `WinClips` records the slow-motion takedown of a city win from the canvas with `MediaRecorder` (`captureStream(30)`, 2.2 Mbit/s, from the start of the takedown camera to the result card, 6 s at most) and stores it in IndexedDB (`globerun_clips_v1`, keyed by city). Recording starts only after the win is settled. After each save only the clips of the cities `EndingTour.picks()` would visit are kept (four at most), a city's closer win replaces its clip, and a new tour clears them. In the tour a stop with a clip plays it after the city's drive (8 s at most); if the video does not start within 3 s, or there is no recorder on the device, the tour goes on to the next city. `window.__noClips = true` turns recording off.
- QA: `tools/qa/campaign.py` (39 checks).

## Monster road navigation (`BossNav`, `tools/qa/boss_nav.py`)
- Map data comes in fragments (London: 652 pieces, the main network 732 junctions, 46 dead ends on it). A monster must stay on the main network and run to a far junction on it.
- `_field` is a Float64 Dijkstra. It used to store distances in a Float32Array: the stored value was rounded, the popped one then read as stale, and the search stopped early. Most junctions had no route, so the monster picked exits by eye and wandered into dead-end stubs.
- A missed charge used to put the monster on the nearest road of any kind, which could be an alley or a cut-off stub where it shuttled up and down. `_endCharge` now uses `BossNav.nearestMain`.
- Safety net: off the main network for 3 s, the monster steps onto the nearest main road and picks a new destination.
- Measured on the casual bot (Normal, step 6, parts level 1, one chase per city and ride, 60 chases): before 41 wins, 1.0 s off the network on average (25 s in one Cape Town chase, one Sydney chase spent on a single road), revisit 0.24; after 44 wins, 0 s off the network, revisit 0.13. An earlier note here said the exact field made chases much harder; that came from 7 chases and did not hold up.
- `sim.py` rows also give `span`, `revisit`, `edges`, `stay` (longest time within 70 m) and `offMain`.
- **No teleports.** The monster's position is worked out from its road, the distance along it and its lane offset. That position jumped when the lane offset was re-expressed on the next road at a junction, when it was clamped to a narrower road, when a wall slam cut the knock-back short, and when a move ended: in 30 bot chases the body moved 3 to 24 m in a single frame 101 times. `updateRunawayBossAI` now keeps a correction (`b.corrX`, `b.corrZ`) that takes up such a jump and fades in about 0.3 s, and the body never moves further in a frame than its speed, a hard swerve (16 m/s) and the knock-back allow. A step of more than 30 m is a deliberate placement and is not smoothed. After: 0 jumps during chases (the takedown launch is meant to fly). `SIM_JUMPS=1` makes `sim.py` rows list each jump.

## State flow between features (`tools/qa/state_flow.py`)

`state_flow.py` plays the joins between systems through the real game loop rather than calling a scene
directly. These are the rules it guards:

- **Entering a stage.** The `diving` loop branch calls `StageFlow.startCity()` once (`app.diveStarted`). The camera work is `GlobeDive`: in 1.15 s the globe turns the stage's city to the front, from wherever the player left it, while the camera comes round the globe and down onto that city's lever. Its state is one fresh object, `app.dive`.
  Calling it every frame restarted a story scene that was still playing.
- **Final win.** `finishHighlightReplayToPoster` sets `app.mode='endingStory'` before the ending story.
  `endingStory` and `endingRecap` share the `endingCredits` loop branch, so the clock, the loss
  check, the result card and the auto-flight never run under the ending.
- **Next stop.** `nextStopAfterWin()` is the one answer for the result card, the auto-flight and
  the continue button: a due bonus stage, then the final or escape, then the locked random city.
- **Play time.** In `tick`, a gap between frames longer than 50 ms (paused, tab hidden, app in the
  background) moves `app.stageStartMs` forward, so best times hold only played time.
- **Final arena wall.** The clamp uses a fixed radius from `_dims(b)`, not the contact radius that
  changes as the Titan turns.
- **Cloud save.** One write at a time. A change made during a write (`markDirty` bumps `seq`) is sent
  right after it; a failed write is retried 8 s later. The payload carries `journey` and `story`.
  - `Journey.merge`: local order first, then the other device's extra cities; counts take the max;
    the closest win takes the smaller margin.
  - `Story.merge`: union of seen scenes.
  - `GameMode.merge`: the tour's lowest difficulty (`tourMin`) wins.
- **Journey.** `Journey.s.ride` records seconds per ride; the recap's most-driven ride uses it,
  falling back to wins per ride for older logs.
- **Story radio.** `TourStory.playNext()` plays a waiting line in the flight, on the globe, while
  diving or at the mount pick, never over a story scene. The continue button skips the flight, so
  `launchDiveIntoCity` asks for it too.
- **Star rule text.** Korean: 하트를 절반보다 적게 잃기 (matches `dmg < maxHearts / 2`).

## Ground spray off the road (`05v_road_feel.js`, `tools/qa/ground_fx.py`)

Driving on the grass kicks material up from the rear wheels (or feet), in three layers:

- **Soft dust.** `RoadFeel.puff` draws one `THREE.Points` cloud with a small shader: round, feathered puffs that swell and thin out. Colour is scaled by the scene light (sun plus sky), so a night field does not throw glowing clouds. Puffs fade right in front of the camera.
- **Clippings.** Five short blades per clump, darker at the root. Greens are the turf's own. They are light: air drag holds them up and they flutter instead of tumbling. A hard turn throws more to the outside.
- **Clods.** Small rounded lumps of earth, sand or snow, lit by the scene.

Clippings and clods shrink away within about 2 m of the camera rather than filling the screen.

The old solid green spray spheres (`spawnSurfaceContactSpray` 'offroad' and the green `spawnDriftPuff`) no longer run on grass. Gravel uses the soft dust. Sheet ice throws snow dust and ice chips.

## Game text: say what happens, not the numbers

Floating texts, tips, ride and item cards, part upgrades and difficulty cards describe what the player sees or does. They do not give multipliers, seconds, gauge points or percentages.

- **Avoid:** 피해 1.5배, 2.5초 감속, 게이지 +26, 30 필요, +15%.
- **Use instead:** 반격!, 빈틈 공격!, 게이지 충전, 게이지가 더 빨리 차요.

Numbers stay only where they are the thing itself: the clock, time callouts, trophy conditions and the result card's star rules.

## Design system v2 (`01_head_and_ui.html`, end of the main style block)

Every screen shares one look, set by CSS variables in `:root` (`--ui-panel`, `--ui-line`, `--ui-accent`, `--ui-text`, `--ui-sub`, `--ui-shadow`).

- **Panels.** Dark panels with a 1 px light edge and a soft shadow. There is no white rim, no black outline and no hard drop. Light HUD cards (`.tan-panel`) follow the same edge and shadow.
- **One accent.** Yellow is the main action everywhere: START, 시작, 출격, 계속하기 and the primary result buttons. Secondary buttons are quiet glass circles. Red (`.red-ribbon`) is only a small tag (logo, NEW BEST, SPACE); panel headings are plain titles.
- **Bars and pips.** Bars use thin dark troughs with flat fills. Stat bars and upgrade pips use the accent.
- **Type.** Pretendard (SIL OFL) is used for text. `'GR Title'` is Pretendard ExtraBold for headings and buttons (it replaces Black Han Sans in the DOM). Russo One is kept for racing numbers. The fonts are dynamic subsets under `vendor/fonts/pretendard*`, so a phone loads only the glyphs it shows.
- **No `backdrop-filter`.** It re-blurs the live 3D view every frame on phones. Panels are opaque enough without it.
- **Old rules converted.** Component rules written for the old kit were converted mechanically: 2–3 px white borders became 1 px lines, and `#0b1235` outlines and hard drops were removed. Components with their own boxes (mount pick, mission card, first conquest, cruise card, radio line, item roulette, trophy toast, bonus HUD) take the shared panel through overrides at the end of the style block.

### Difficulty select (`GameMode.ask`)

The screen is laid out like a console difficulty screen:

- the three levels are a list on the left, each with level pips and a CLEARED mark;
- the focused level is described on the right;
- one 시작 button starts the tour.

Tapping a level focuses it, and tapping it again picks it. Arrow keys and Enter also work.

## Scenery toward a kart-racer look

- **Trees.** Crowns are soft clumps of four overlapping balls of 80 triangles each, 320 per crown (pines are three rounded tiers), shaded darker underneath and lighter on top by vertex colour. Each kind is still one instanced mesh per map square.
- **Horizon.** Rolling dome hills replace the pyramid cones. Alpine cities keep pointed peaks.
- **Grass.** Mowed-lawn bands, soft mottling and fine blades.
- **Asphalt.** A deep warm grey with fine aggregate and very little sky reflection, so kerbs, lines and karts stand out.
- **Grade.** Saturation 1.18.
- **Water band.** Each city has a scenic river or sea strip on its `waterSide`. It is scenery, not mapped water, so `waterShoreDepth` puts its shore past every real street it would cover (42 m of beach between); only a mapped bridge may cross it (the Golden Gate). Before this, the strip started at 490 m whatever the map held, and in 13 of 15 cities it drowned real streets (Seoul's City Hall and Sejong-daero). Boats keep to one side of the generated bridge and turn round before it, since its deck lies at the waterline.

## City kit (`03m_city_kit.js`, assets/citykit/, Astra task E)

`CityKit.ensureCity` loads with the map, alongside the landmarks. It loads the 33 models once and keeps them, about 1 MB. It loads the facade textures per city and releases the styles that city does not use. Each model becomes one merged geometry with position, normal and uv, plus its one material, so props batch through `StaticBatcher` and trees draw as instances. When a file is missing or late, every use falls back to the procedural version.

- **Trees** (`buildCityStreetFlora`). Each flora kind uses a mix of variants. Every fifth street tree is a bush. Trees are instanced per variant per 400 m square.
- **Street props.**
  - Lamps replace the procedural lamps: a single lamp's arm points over the road, a double lamp sits along wide roads, and `CityKit.setNight` makes the heads glow.
  - Traffic lights face the incoming road.
  - Benches, bins, planters, hydrants, bollards and bus shelters sit on the sidewalk between trees, up to 260 per city. They are kept off roads, water, landmarks and tree spots. Shelters and planters are solid; the rest give way (see "Solid street scenery").
- **Facades.** OSM buildings take a style per city from `CityKit.STYLE`; buildings over 34 m use glass.
  - UVs are 24 m x 48 m per tile.
  - The night masks join `LiveAtmosphere.nightMasks`.
  - A 6 m ground-floor ring, inflated 7 cm from the footprint, carries the shop fronts.
  - Roofs use `roof_flat`. Up to 140 roof props sit on flat roofs of mid-rise blocks.
- **Cost (rendered triangles over a frame with shadows, before -> after).** Seoul 0.66M -> 1.22M, Paris 1.06M -> 1.27M, Rome 0.89M -> 1.07M. Draw calls rose 6 to 13%.

## Globe frost (`Chapter`, `05zc_campaign.js`)

The globe tells the story of the tour in ice:

- **Title.** Before the opening story the title shows the world as it was, with no ice. A journey under way shows its ice from the first frame of the title, with the freed cities thawed: `FreezeCine` is the only time the ice spreads on screen (owner, 2026-12-25).
- **Freeze.** Once the opening story has run (the monsters have come), a thin sheet of frost spreads over the globe from every city a monster still holds, in `FreezeCine`. Progress that arrives later (from the cloud) is shown as it stands, with no spread and no shattering.
- **Thaw.** Each city set free thaws a circle round it (`MELT`, in radians on the globe). Its ice shatters rather than melts: a flash at the city, the cracks lighting up in a ring that runs outward (`uB`, burst progress 0 to 1 per city, `BURST` 1.5 s), the circle opening behind it, glass shards thrown off the globe (`_shatter`, `THREE.Points`) and a glass break with a low boom. It plays on the flight out of that city, a little after take-off (`StageTransit.update` calls `Chapter.update`), and only for the city being left; a city freed with the globe off screen shatters the next time the globe shows. Antarctica keeps the plain melt and counts as a city until the final is won. `tools/qa/thaw_ring.py` checks the burst on the flight, that only the city left bursts, and the full radius at the end.
- **End.** When the final is won, the last of the ice melts away.

The shader takes the cities as `uC` (direction, and the thaw radius or -1 for a city still held). `tools/qa/campaign.py` checks the iced globe, the thawed cities and the final melt.

## Final duel: shown attacks, transformation, legs, ice arena (`05q_final_duel.js`)

- **Attacks you can see.** No red circles or lines. Ice spikes crack the ice first, then the tips push up and shake before they burst out (a main spike and a crown of smaller ones over the cracked patch). Icicles fall from about 45 m with their shadow gathering under them. Before a charge the Titan crouches and paws the ice; the core car spins its wheels and smokes before it charges. The frost beam gathers as a ball of light at the chest, with ice drawn in. Mines glow violet. `CAUSE` and the tips name these cues. `_zone` keeps its timing, so `tools/qa/sim.py` dodges as before (`k.ice` is set when the attack lands).
- **The rink from the first frame.** `StageFlow._showCityWorld` calls `FinalDuel.stage()` for the final, so the ride is picked standing on the ice (it used to be picked on the road that lies under the rink), and the minimap shows the rink as a disc instead of those roads.
- **No markers on the final boss.** No red pulse trail under its feet and no lock-on diamond; its gauge sits at its shoulders and stays on screen however close it is.
- **Transformation.** At the break, a heart of light tears out of the chest and rises while the shell shrinks and crumbles. The shell bursts at 4.6 s, ice streams into the falling heart, and the core car unfolds round it at 5.45 s, overshoots and settles. The camera follows the heart. The cut is 6.6 s (was 5.4 s).
- **Legs.** The Titan is one sculpted mesh with no rig. `TitanRig.of` bends its legs in the vertex shader (and the shadow depth material): vertices below the hip turn round the hip and below the knee round the knee, left and right in opposite phase. `_legTick` drives the stride from its speed, stamps before a charge or a slam, keeps the standing foot on the ice, and adds a footfall puff, shake and thud.
- **Last blow.** When the core car's gauge falls to 12% (`_lastStart`), the attacks, hazards, mines and storm stop, the fog thins, the music ducks, and 15 shards of light (one per city) gather in a ring over the player's car. You cannot be hurt, and the clock stands still and is put away (`FinalDuel.holdsClock` in `RunClock.running`, `#topCountdownWrap.duel-held`): it used to be pushed back up to 10 s every frame, which showed as a red 10 that never moved. After 2.2 s the car turns and drives in head on, faster each second; a ram, a run at it from close by, or (after 8 s) simply being near it ends the fight (`_lastUpdate`, `_lastHit`). Only a ram counts: physics sets `FinalDuel._lastRam` round its ram damage, and other damage (a hippo landing, a grind) does nothing while the last blow is up. It starts at 12% of the form's real health (`b.maxHp`, after difficulty and the losing-streak ease), as do the cracks and the rage at 40%. The takedown cut stages the impact. `sim.py` no longer gets stuck here.
- **Sheet-ice arena.** The ring is sheet ice: cloudy blue with white cracks, the sky caught at grazing angles, and glints that twinkle as you move (`_iceMat`, a standard material with its colour drawn in the shader, so shadows and the sunset still fall on it). Outside is packed snow. The ring is closed by a bank of snow mounds with clusters of blue crystal behind (instanced). The Antarctic horizon uses rugged glacier peaks (`glacierPeakGeo` in `05_openworld_signs_agents_items.js`). The fog is lighter and bluer.

## Hit hitch (`tools/qa/hit_perf.py`)

Rams had grown a visible hitch. Measured in Paris (chase, 20 rams, Chromium):

| | before | after |
|---|---|---|
| draw calls, normal frame | 626 | 598 |
| extra draw calls on a ram | about 70 | none |
| triangles, normal frame | 624k | 410k |
| JS time of a ram frame (median, drawing off) | 18 ms | 11 ms |
| forced page layouts during the rams | 347 ms | 0 |

What changed:

- **FX pools are instanced.** Sparks, debris, smoke, speed streaks, the hoops of Ring Rush pickups and skid marks are each one `InstancedMesh` (`FXPool._pool`, `_sync`). The pool code keeps its stand-in objects (position, rotation, scale, visible, `material.color`, `material.opacity`); `_sync` packs the visible ones once a frame, with the colour per instance and the opacity in an instanced attribute.
- **Kit trees far away use a stand-in.** A kit tree is about 500 triangles. `FloraLOD` draws the trees within 95 m of the camera as the kit model and the rest as a crown and a trunk of about 100 triangles, in colours sampled from the model's texture. Each chunk has the two instanced meshes and is re-sorted when the camera moves 6 m. This brings the triangles back to what they were before the city kit.
- **No forced layout.** The old way of restarting a CSS animation (remove the class, read `offsetWidth`, add it back) laid out the whole page mid-frame. The gauge did it every frame near the monster. `restartAnim(el, cls)` puts the class back on the next frame instead, and the gauge pulses at most twice a second for the slow trickle.
- **Text is stamped.** Floating lines and damage numbers are drawn once into a small canvas and then stamped; outlined text, emoji above all, was slow to redraw every frame.
- **Dents cost less.** `CrumpleEngine.deformVehicle` works on the arrays directly and re-shades only the triangles round the moved vertices (a vertex-to-triangle table built once per geometry, at stage load by `prepare`). It uploads only the changed span of the position and normal buffers. A throwaway ball is dented at load so the first ram does not pay for the engine warming up.

## Review fixes, December 2026 (`tools/qa/review_fixes.py`)

- **Interrupted ending.** A final win saves `finalBeaten` with `endingSeen: false`; `playFullEnding()` runs story, tour, recap and credits, and only the credits set `endingSeen`. If the app closed in between, the globe offers the ending once per session (`EndingResume`, `05zc_campaign.js`). The passport has "Watch the ending again". Cloud merge: `endingSeen` true wins.
- **New game** clears `Story.seenMap` (`Story.reset()`), so the opening and stage stories play again.
- **City kit.** `CityKit.inflate` grows the shopfront ring outward for both windings. Building walls take v from height (`wallUvFromHeight`), so facades are upright and the ground strip uses the whole texture.
- **Night masks** of facades not in the live kit are dropped when a city is prepared.
- **Cloud save** shows "synced" only after a write succeeds; `flush()` waits for a write in flight and writes again if something changed meanwhile.
- **Bonus results** build their own poster with the next destination; the Titan escape counts toward the tour's difficulty record.
- **Service worker** deletes only its own old caches (`globerun-*`).
- **Ending lore.** The second ending panel says the monsters became guardians of their cities again. Voice lines that named red markers, and the old ending line, are out of the manifest until re-recorded (`docs/gemini/voice_lines_v5.md`).

## Second review, December 2026 (`tools/qa/review_fixes2.py`, cloud checks in `state_flow.py`)

- **No composer.** When post-processing cannot start, the game draws directly. Code that needs the scene uses `RenderFX.liveScene()`, never `RenderFX.composer.passes[0].scene`.
- **Fog has one owner.** `updateDynamicSunAndSky` sets the fog every update. The final duel's fog comes from `FinalDuel.fog` (so the last blow thins that value, not the scene's). A city event or a desert sandstorm that puts in its own fog marks it `.owned`; while you drive, the sky leaves an owned fog alone and only hands a city event its base density. Once the run is over (win cut, replay, result) the sky sets the fog again, and a sandstorm still blowing when the chase ends stops (`tools/qa/sweep_fixes.py`).
- **Cloud save.** Every write reads the player document inside a Firestore transaction. A different `revision` returns the remote save for a local merge outside the retryable callback. The next transaction rechecks that revision before replacing the document. Legacy saves start at revision zero. The newest `newGameAt` owns the tour. Records and trophies survive a reset.
- **Waiting for saves.** Local changes increment `seq`. The badge shows a completed sync only after `savedSeq` catches up and no write is pending. A failed read leaves the save pending. A flush normally waits up to four seconds, including any in-flight transaction. A late commit can still finish. Signing out waits for confirmation that the changes reached the server.
- **Cleared difficulty** is saved in the mode state (`GameMode.lastClear`), so a resumed or replayed ending names it.
- **Bonus results** name `nextStopAfterWin()` (the same stop as the NEXT button and the auto flight) and keep 0 stars as 0 (`??`, not `||`).

## Bug sweep, December 2026 (`tools/qa/sweep_fixes.py`)

- **Trophy pop-ups** wait while the ending story or joyride (or any story scene) plays and show once it is over, so "Round the World" lands on the journey recap, not on the art.
- **Stale QA scripts.** `flow.py` and `mobile_flow.py` now pick the difficulty when a new tour asks for it; `mobile_flow.py` opens the training ground from the lobby button (the first START no longer goes there).
- **Sweep coverage** used for this round: every script in `tools/qa` on phone, tablet and PC; every city played in a row (dive, chase, win, result, back to the globe) with and without the post-processing composer, checking page errors and JS heap and GPU object counts after each city; the final through the whole ending in English with no composer; the cloud payload checked against Firestore's rules (no `undefined`, no nested arrays) for a fresh start, a full tour, NEW TOUR+ (since removed) and a new game.


## Save and driving regressions

Run `npm test` (the two-device tests are the `tools/qa/unit/*.devices.cjs` files) for the in-memory two-device tests, delayed saves, ending difficulty, final ram direction, keyboard and graphics interruption checks. These tests require no Firebase account. For the rendered game, run `tools/qa/review_fixes2.py` and `tools/qa/state_flow.py` against a local build.

## Third review, December 2026 (`tools/qa/review_fixes3.py`, tour checks in `tools/qa/unit/*.devices.cjs`)

- **NEW GAME** opens a yes/no card (`askConfirm`) that says what is erased (cities, stars, parts, story) and what stays (trophies, best times). Nothing is armed on the settings button, so closing and reopening the settings cannot leave a one-tap reset; cancel and a tap outside do nothing.
- **The final counts at the takedown.** `onBossBustedVictory` saves `finalBeaten`, `endingSeen: false` and the cleared difficulty, marks the cloud save dirty and flushes, and sets `app.finalJustWon`. The replay then plays the ending only for that flag. Quit during the 5.65 s takedown and the game reopens with the ending offered (`EndingResume`), not the battle.
- **A run belongs to a tour.** `loadAndDiveIntoCity` records `app.runTour = currentTourId()` (the tour's NEW GAME time). When a sync brings a newer tour from another device, `abandonStaleRun()` returns the old run to the globe with a short message and drops its win; `onBossBustedVictory` also refuses a stale run.
- **One city load at a time.** `launchDiveIntoCity` is single-flight: a second call returns the same load, START is disabled while it runs and re-enabled whatever happens, and city taps on the globe are ignored meanwhile (`app.cityLoading`).
- **Last blow, who lands it.** `FinalDuel.canFinishRam(ux, uz, t)` always needs the player driving forward (never parked or reversing). For the first 8 s it also needs pointing at the car and closing on it; after 8 s either one is enough, and after 16 s any forward run near it lands, so the held clock cannot leave the fight running for ever (`sim.py` had runs circling the car with no end).
- **Titan escape before the final.** `SpecialStages.mandatory()` asks for the escape from 11 cities on, also with all 15 (two devices' cities merged can skip past 14), unless the final is already beaten. `pickNext`, `pendingSpecialCity` and the lobby START check it before the final.

## Freeze cinematic after the opening (`FreezeCine`, `05zc_campaign.js`; `tools/qa/freeze_cine.py`)

The first START plays the opening story, then the world freezes over on the globe (about 6.6 s), then the first dive. A transparent `#freezeCineSkip` layer covers the screen: a tap skips to the frozen globe and goes on, and it keeps the globe from being turned meanwhile. The lobby is hidden while it plays. It does not play when the ice is already on (a reload), or under `__qaSkipFlow`.

- **0 to 1.75 s:** a low boom and a glass crack; cold rings go out from every city the monsters hold (`uRing`), each city a little after the last (a per-city delay in the shader's seed distance); the camera shakes briefly.
- **0.6 to 4.8 s:** the ice front moves steadily (`FreezeCine.cover()` turns the front distance into `uCover`), frost veins grow just ahead of it (`ahead`, drawn from Worley cell edges), crackles pan left and right, a band-passed noise wind rises, icy flecks (`THREE.Points` on the globe) drift down onto it, the camera pushes in and the globe turns.
- **4.9 to 6.6 s:** a sheen crosses the face of the globe left to right (`uSweep`, world-space normal) with a high glass ting; the camera eases back.

The shell shader keeps three things after the cinematic: patchy thin-ice cracks and hairlines (Worley edges masked by `fbm`), a faint icy rim (fresnel) and the existing sparkle. The cell pattern is only worked out where ice or the frost front can show. `uFx`, `uRing` and `uSweep` are 0, -1 and -9 outside the cinematic.

## Ring Rush (`RingRush`, `05i_special_stages.js`; `tools/qa/thaw_ring.py`, `bonus_sim.py 4 rings car,hippo,bike,dino casual`)

Modelled on the ring runs of the 3D Sonic games (owner, 2026-12): rings come as lines you run through, not one by one.

- **One line round the loop.** The car starts at the head of the loop's longest side (`_loop`) and the rings wind once round it, 11 m apart in runs of eight with a gap to breathe and to pass a car: no junction, no sharp turn. High rings stand after the jump ramps. 113 rings, goal 40 (stars at 40, 52 and 64). The straights inside the loop and the country roads outside have none (they used to, which left rings nobody could reach). Casual bot on Normal: 9 of 16 runs reach the goal, 27 to 73 rings.
- **Through the ring.** A ring counts as the car goes through it: when it crosses the ring's plane, or at its closest pass if it clips the edge. It flashes white, turns gold again and swells where it stands, so the camera flies through it after the car. Sparks leave its two sides, the chime climbs and rings left and right by turns, a rush of air, a short widening of the view, a tick in the hand, the counter jumps.
- **A chain is speed.** Each ring gives a kick and a short boost that lasts to the next one, up to 8% over the ride's top speed. It never slows a ride that is faster: before, every ring cut a dash back to 155 km/h. There is no hit stop and no shake. Every tenth ring in a row is a surge (longer boost, deeper sound, a gold edge). The gold edge marks the first ring and the surges only; at every ring it would strobe.
- **Drawn along.** While a chain lasts, the next ring of the line gently draws the car to its middle (`_draw`). Steering the other way, or a car in the lane, lets go at once.
- A crash breaks the chain. Rings further than 180 m are not drawn.

## Hearts everywhere they are shown (owner, 2026-12)

- `PhysicsArena.costsHearts()` is the one place that says whether a collision costs hearts: the chase, the free ride before the warning, and every bonus stage. Not the training ground, a countdown, the city drive, or the first free ride while it teaches. What the free ride costs is missing in the chase; losing the last heart there is a K.O. like any other.
- Out of hearts fails a bonus stage: the slow-motion wreck, no stars, no reward, no podium, the retry poster, and the stage is still to be done (`BonusRunner.finish(false)`). Before, Ring Rush paid out by the rings collected even after a wreck, and the Grand Prix showed hearts that nothing could take.
- In the Grand Prix a square hit on the barrier (over 16 m/s) or a debris pile costs half a heart, a hard meeting with a rival (over 18 m/s closing) a quarter; a scrape along the wall and ordinary shoving are free.

## Grand prix intro and standings (`GrandPrix`, `05o_grand_prix.js`; `tools/qa/race_drive.py`)

- **Intro.** The grand prix has no picture story. After the grid is set (`setup`) the camera visits each rival in grid order, then the player's car, then a wide shot down the grid (`flyby`, mode `gpIntro`, letterboxed), with the racer's flag and name at the top left. The first time, the three story lines run as captions with their voice clips (`story_gp1..3`) and the scene is marked seen; later starts are a short version. A tap skips it. `BonusRunner.start` waits for it before the BONUS banner and the countdown (`_banner`).
- **Standings.** A big place number under the minimap (gold, silver and bronze for the podium places, a green ▲ or red ▼ and a pop when it changes) and a column of racer portraits down the right side that reorders as the race order changes, the player's ringed in yellow. The portraits are the racers' own models, rendered once per race into a small render target (`_portrait`). The top pill keeps only the lap and the gap. Both go at the podium.

## City drive (`StageFlow.beginDrive`, `05g_flow_voice_tension.js`; `tools/qa/race_drive.py`)

A freed city shows a DRIVE button in the lobby beside START. It loads the city as usual and keeps the free ride with no end: no monster, no clock, no hearts, no skip. Passing near a landmark (75 m) names it once at the bottom. The pause menu offers EXIT only (no RESTART). START on the same city still runs the normal stage. `app.cityDriveNext` carries the choice through the load; `app.cityDrive` and `body.city-drive` hold while driving; `StageFlow.abort` ends it.

## Walls, landmark walls, podium sound, animal gaits (December 2026)

- **Swept wall step.** `PhysicsArena.stepPhysics` (step 4) walks the path from last frame's resolved spot (`wallX`, `wallZ`) to the new one in steps of half the mount's radius. At the first step whose centre is inside a wall the mount is put back one step, and the usual push-out then meets the wall it reached. At dash speed (up to about 100 m/s, 5 m a frame at 20 fps) the mount used to jump over thin blocks or be pushed out of their far side. Gliding along a wall keeps the centre a radius away, so it is not held back. A jump the velocity cannot explain (a respawn, a cut) is not swept. `PhysicsArena.wallAt(x, z, r, y)` answers whether a circle touches any wall.
- **Landmark walls (`landmarkWallBoxes`, `05_openworld_signs_agents_items.js`).** A landmark used to collide as one box shrunk to 82 % of its bounds, or a 13 m block when the model was over 140 m across (the Eiffel Tower, Table Mountain), and drive-through arches had no collider. Now every triangle of the model between 0.6 m and 3 m is drawn onto a 1.5 m grid in the model's frame. Gaps narrower than a car are closed, enclosed courtyards filled, specks up to 3 m across (poles, signs) dropped, and the cells merged into boxes (`registerBuildingBox(..., {exact: true})`). Openings a car fits through stay open: between the Eiffel Tower's legs, the passages of an arch. A drive-through arch is turned along or across its nearest road, whichever puts fewer pillars on the road.
- **Audit.** Horizontal rays at 1.0 m and 2.4 m over all 15 cities found 2,499 wall cells (4 m) with no collider before and 1,156 after. Near landmarks the count went from 1,293 to 7. What is left: bridge parapets, boats and vehicles (they have their own collisions), and props under 3 m. Some landmarks stand on roads (Table Mountain, the Rome arch's pillars, the Castle of Good Hope over a footpath); those roads now end at the landmark instead of running through it.
- **Grand prix podium.** The ceremony frame turns the driving loops off (`SoundStudio.updateFrame(..., false)`), as the other cinematic frames do; the race engine used to keep running under it. `SoundStudio.playPodiumTheme(win)` plays `assets/music/podium_win` (a win) or `podium` (2nd or lower) in place of the race track (`bgmMode` `'podium'`). It rings out into the result card, and the city track resumes where it paused. A run boundary ends it (`stopRunVoice`). Both cues are original short orchestral fanfares rendered with FluidR3 GM (`tools/music/podium_theme.py`). Keep the file names to swap in Lyria recordings later.
- **Animal gaits (`MountGait`, `05e_player_systems.js`).** The hippo's and dino's legs step from the speed the mount really moves at, in driving and in every scene that moves the mount itself: the takedown charge and run-through (with its slow motion), the highlight replay, the ending ride. They used to stand still while the body glided. At a standstill the legs settle under the body and the animal breathes. The takedown run-through stops at a wall instead of running through a building.

## Solid street scenery (`SolidScenery`, `StreetProps`, 2026-12)

A ride used to pass through trees, shelters, sign gantries, bridge towers and railings. Now everything beside the road reacts:

- **Solid** (`PhysicsArena.registerSolidProp`): the trunk of every street tree (its crown is not), bus shelters, gantry posts, bridge towers and bridge railings. A hit is a wall hit (`_hitWall`: a head-on hit stops the ride and chips a quarter heart above 90 km/h, a graze only slows it). A jump clears whatever it is higher than. A tree trembles and drops leaves. The size comes from the geometry between 0.3 m and 1.6 m (`SolidScenery.footprint`); a mesh is registered by marking it `userData.solidProp`.
- **Gives way** (`StreetProps`): lamps, traffic lights, benches, bins, bollards and hydrants are knocked over for a little speed; bushes are flattened. All stand again next run.
- **Kept apart from the buildings.** Only the ride asks for the solid props. The chase camera, the steering help, the monster's wall slam and the shore line go by buildings alone, so a row of trees does not pull the camera in or hand out wall-slam damage.
- The swept step meets a prop with the ride's own width, so a dash cannot jump over a trunk. Trees keep 1.4 m clear of every road.
- `tools/qa/collision_audit.py` checks this too (`every_street_thing_reacts`): no open post, railing or furniture beside a road in any stage.

## Look and mix pass (2026-12-24)

What an inspection of the running game found, and what was done. Pictures were taken by hour, weather and city; the sound was recorded from the mixer's own buses and measured.

- **Light by the hour (`DayLight`, `05f_live_atmosphere_and_transit.js`).** The live clock used to give one of three looks, with noon light from 6:15 to 17:45. Five looks (night, last light, sunset, golden hour, noon) are now blended by the height of the sun. The hour is read in quarters, because every change bakes the environment map again. The fixed looks in `TIME_MODES` serve the special stages.
- **Haze.** Fog density 0.0009 (0.0014 in rain; it was 0.00016), in the horizon's own colour, so far blocks sit back. A city event or the duel still owns its own fog.
- **Clouds (`CloudField`).** One instanced mesh of soft puffs, lit from above in the hour's colours, instead of 24 groups of flat grey balls.
- **Grass (`GrassField`).** Tufts on open ground in a 100 m square that wraps with the ride: 900 on the high tier, 440 on medium, none on low. Without something standing on the verge there was little to read speed from. Not on roads, sidewalks, sand by the water, walls, or in stages with plain ground.
- **Soft particles.** `FXPool._pool(..., soft)` fades a round particle toward its outline; smoke and sparks were discs with a hard edge.
- **The mix.** Measured in Paris with the car, gas held (RMS): engine -12 dB, music -32 dB, a ram -10 dB, so the engine covered the music and a ram hardly rose above it. Now engine -26, music -27, a ram -13. The engine's synth is a bed under the recorded engine, and `musicBus` is up 5.6 dB.
- **`driveBus`.** Everything that runs on while driving (engine, tyres, road, thrust, the monster's engine) has its own bus, without reverb, and dips with the music under a hit or a voice.
- **Sound in space (`SfxBank.hear`, `at: { x, z }`).** A sound in the world is panned to its side and fades with distance. The monster has an engine loop of its own (`BossLife.voice`), so you hear which way it went.
- **The music follows the game (`SoundStudio._toneFrame`).** One low-pass filter: muffled in a pause, held back through the warning and the countdown, wide open when the chase starts, dull in slow motion.
- **No surf inland.** The wave noise had a floor of 0.32 in every city; it now depends only on how near the water is.
- Cost: the same number of draw calls, about 20,000 more triangles on medium.

## Living cities (2026-12-24)

The sky was clouds and stars, the horizon was boxes and cones, and every city had the same two-bar birds. Now each stage has a backdrop, a cast and street things of its own. Data tables name what each city has; to change a city, edit its row.

- **Skyline (`HorizonView`, `05zd_horizon.js`).** One ring 1.5 km out, drawn once per city into a 4096 x 384 canvas from shapes named in `CITIES` (`['bridge', 158, 260, 0.6]`: kind, degrees round the ring, height in metres, nearness; 0 is the land side, 180 the water). The canvas holds data, not colours: red is nearness, green a window's light, blue snow or white by day. The shader colours it with the live sky, so it follows the hour, and windows light up after dark. A fog event hides it. An outline that goes all the way round is made of whole waves, so it meets itself. The old cone hills are only used where there is no skyline.
- **Night sky (`SkyShow`).** Fireworks (one `Points`, a spark's flight worked out on the GPU), searchlights, a drone show that flies figures, and the aurora over Antarctica. `SkyShow.celebrate(sec)` fires in any city at any hour; a win calls it. None on the low tier.
- **The cast (`CityLife`, `05ze_city_life.js`).** Birds by species (wing beat in the vertex shader), helicopters over the monster with a spotlight at night, balloons, blimp, jet team with smoke, shield kites, dragon kite, paragliders, sky lanterns, petals, dolphins and whales. `CITIES` lists who appears where. Each part is a function of time and the camera; none of it touches the race. `CityLife.view` runs in `presentFrame`, so it goes on in cinematics.
- **Two things to play with (`CityLife.update`, chase only).** A flock rests on the road ahead; driving through it gives 5 gauge, about every 12 s. Once a chase (after 9 s, when the monster is over 70 m away or 40% of the clock is gone) a helicopter drops a supply crate on the road ahead: 35 gauge. Both live in `CityLife.play`, one object per run, cleared in `RUN_RELEASES`.
- **Stalls and lamp dressing (`CityProps`, `05zf_city_props.js`).** Fruit and spice stands, food carts, vending machines, phone boxes, kiosks, surfboards, cafe tables: `StreetProps` of kind `stall`, so a ride goes through them for 5% of its speed and the goods fly. At most 60 a city, 48 m apart. Lamps carry banners, lanterns or flower baskets as children of the post, so they fall with it.
- **Sand.** Cairo and Dubai stand on sand (`HorizonView.sand`), not on lawn.
- **Sounds (`LifeSound`).** Sixteen calls and engines synthesized into `SfxBank` (one a frame after the audio unlocks), no files to download. A `*_loop` is rendered one lap ahead, so its ends meet.
- **Climax (`SoundStudio._climaxFrame`).** In the last 15 s, or with the monster at 30% or less, the music gets a low and a high shelf and a riser leads in. The speed of the music is not touched (that crackled), and no drums are laid over it: measured with librosa, most tracks drift 50 ms or more from a fixed beat grid.
- Cost: 7 to 13 draw calls and 7,000 to 20,000 triangles on the high tier. `tools/qa/city_life.py [out_dir] [city-id,...]` checks every city and takes pictures.

## Bonus goal celebration (`Celebration`, `05i_special_stages.js`)

When a bonus stage ends with its goal reached (a star or more), the stage ends with a show before the result card. Party poppers fire confetti up from both bottom corners (twice; three times for three stars), and paper falls from the top for 2.4 s (3.2 s). The result's own words ("목표 달성!", "탈출 성공!") pop in as a gold banner, a pop sounds (`SoundStudio.playConfettiPop`), and the podium fanfare plays (`playPodiumTheme(true)`). The driving HUD is hidden. The result card comes up 1.75 s in, on the show's own clock (`opt.then`), under the still-falling confetti, which fades by 6.5 s. Below the goal, the card comes straight away with the old trill. The grand prix fires the same confetti on its podium for places 1 to 3. The show is one object per start, drawn on one 2D canvas (`#celebrateCanvas`, taps pass through) and stepped by the game loop. It ends with the run (`RUN_RELEASES`).

## Globe levers (`refreshGlobePins`, `06_live_api_gameloop_bootstrap.js`)

One function styles every city lever on the globe. A city still held by its monster stands up with a red knob. A conquered city's lever is thrown: bent over and pushed down into its collar, with a grey knob under its earned stars. It stays selectable for a replay. The selected city's knob glows yellow and is a little bigger, thrown or not. It runs when the selection changes (`focusGlobeOnCity`) and whenever the tour's progress changes (`syncWorldTourProgressUI`). Before this, progress was only redrawn on a new selection. A city conquered on another device stayed red, and after a new tour from another device the old cities stayed conquered, until another city was picked. Conquered knobs had also been gold (since 15 December), close to the selected yellow.

## Backing out of a wall, voice clips from buffers (December 2026, phone test)

- **Backing out of a wall (`WallUnstick`, 06).** Touch has no reverse control, and auto-gas (the touch default) kept a ride that hit a building head-on pressed into it, too slow to turn, for good. `PhysicsArena.stepPhysics` records the wall a frame pushed into (`wallPush`, outward normal). When the ride has sat against a wall under throttle, slower than 3 m/s, for 0.45 s of play, it reverses (the keyboard's reverse, -20 km/h) with the wheel turned so the nose swings toward the open side, for 0.4 to 1.3 s until the nose no longer points into the wall, then drives on (about a 100 degree turn). It only changes the game loop's throttle and steering for those frames; held input stays the player's, and pressing reverse yourself cancels it. Released at every run boundary (`RUN_RELEASES`). Check: `tools/qa/wall_unstick.py` (all four mounts; on the old build they stayed against the wall).
- **Voice clips from buffers (`SoundStudio._makeBufferVoice`, 02).** The 26 short praise and commentary clips (`vo_`, `mc_`, `fe_`) were one `<audio>` element each. On Android each one is a media player of its own, and waking an idle one on `play()` stalled the frame; these lines fire in the middle of a chase (keep pushing, boss evade, critical). They are now decoded once at the first tap and played as buffer sources into the voice bus, keeping the small `<audio>`-like interface (`play`, `pause`, `paused`, `currentTime`, `duration`, `volume`) the voice code and `stopRunVoice` use. Check: `tools/qa/voice_buffers.py`.

## A clear view of the road (`CenterStage`, `ComicHit`, `ItemRoulette`)

Players said item pickups covered the screen. On a phone in landscape the roulette sat over the road ahead
for almost three seconds, hyper warp streaks filled the middle, and a ram could stack a callout, two
floating lines, a comic word, a damage number and the combo hint on top of the monster.

- **The middle has one owner.** `CenterStage` (`04_physics_and_fx.js`) decides what shows in the middle of
  the screen: the big callout (`FirstRun.callout`) or one floating line (`FXPool.addFloatingText`, from about
  ninety places). A callout holds the middle for its animation; lines show one at a time, wait behind it,
  and are dropped after 1.4 s of waiting. The same line is not queued twice, and at most three wait. The
  combo prompt steps aside while a callout holds. Released at the run boundary (`RUN_RELEASES`).
- **One label at the hit point.** `ComicHit` shows the word with the damage under it in one label; a new
  hit replaces the label on screen. The separate canvas damage numbers are gone.
- **Item roulette.** Small, under the hearts at the top right. It spins for under half a second and names
  the item for a second; the line saying what the item does shows the first time each item is won (kept
  with the first-run hints, so a start over brings it back). The item lines that repeated the roulette in
  the middle are gone; the time bonus names its seconds in the roulette.
- **Warp and super dash.** The tint, streaks and rings start outside a clear circle around the middle, so
  on a phone they fill the left and right edges and the corners.

## In-play type scale (`--play-*`, `01_head_and_ui.html`)

Text over the running game used sizes in `vw`, so a phone held sideways (about 844 by 390) got words sized
for its width: a 186 px countdown digit, a 253 px last-seconds number, a 110 px WARNING, a 96 px race place.
Every in-play text now takes one of five sizes from `:root`, set in `vmin` so the short side decides:

| Token | Phone (390 px tall) | Use |
|---|---|---|
| `--play-hero` | 78 px | one word that owns the moment: countdown, WARNING, TIME UP, last seconds |
| `--play-title` | 35 px | callout and banner titles: lap, phase, celebration, ring combo, critical hit |
| `--play-word` | 27 px | a short word at a spot: hit words, combo count, bonus counter |
| `--play-line` | 16 px | a sentence under a title, alerts, item names, subtitles |
| `--play-small` | 13 px | a label beside a number, item descriptions |

Multiples of a token are allowed where a number must read from afar (the race place, the red last-20-seconds
clock). Menus, modals, the story player and result screens keep their own sizes. A new in-play text takes a
token; the test "text over the running game takes its size from the in-play scale" lists the overlays.

## Titan escape (rebuilt 2026-12, `BonusEscape` in `05i_special_stages.js`)

The old escape kept the Titan behind the camera (a rear-view mirror showed it) and threw ice spikes and a
frost roar. Players could not see what chased them. The rebuild:

- **Camera.** For the stage the chase camera rises and drops back (`BonusEscape.CAM`: 14.5 m back, 8.8 m up,
  0.46 rad more pitch, 55° field of view), so the car sits in the upper half of the screen and the Titan is
  in view below it. During a leap it tilts up the road (`leapTilt`) to follow the jump and show the circle.
  The rear mirror is gone. The escape Titan is smaller than in the final (`scaleMult` 0.5, about 6 m), so
  the camera looks over it; its target markers are hidden. No traffic.
- **The chase.** It holds a gap (13 m, closing to 9 m) measured against your speed away from it, so a clean
  turn is safe; far behind it bounds back (`vFar`); if you stall right in front of it (below `lunge` of your
  top speed) it goes for you.
- **The charge.** A roar (0.75 s), then a straight rush along the line it locked onto where you will be,
  faster than your cruise. Swerve out of the line or dash.
- **The leap.** It crouches on both legs as it runs, jumps (13 m high, 1.4 s) and lands where you were
  going. A red circle with a faint column follows you and locks 0.8 s before landing; out from under it
  you are clear. Then it stands in the road and you drive round it.
- **A hit** costs a share of the ride's own hearts (four hits; three on the bike, which dodges far better)
  and throws you forward; the Titan stumbles. Hearts gone, you are caught.
- **Motion.** `TitanRig` (`05p_monster_kit.js`) holds the Titan's joints for the escape and the final. `run` strides left and
  right: a foot stands only as long as the body takes to pass over it, and the rest of the step is spent in the air, so it bounds
  instead of sliding. Footsteps (sound, shake, dust) come from the feet as they land. For the leap it runs `P.leap.plant` s more,
  digs in with both feet, coils, bursts up, tucks, dives and takes the landing on bent knees. The wind-up and flight times are as before.
- **Difficulty.** Tuned with `tools/qa/bonus_sim.py RUNS escape car,bike,hippo,dino casual`, which drives
  the road grid, swerves from circles and charges and dashes like a casual player. Target: half the
  attempts caught on a normal tour. Last calibration: car 11 of 20 escaped, hippo 5 of 10, dino 5 of 10,
  bike 6 of 10. `P.ride` sets how often each ride is attacked. Humans differ from the bot, so expect to
  retune from real play.

### Final duel moves, ending and City Drive (2026-12)

- **No circling** (owner, 2026-12). The two used to turn round each other: the Titan kept 14 to 34 m off, strafing and bounding to spots round the racer, and the core car fled to points about 50 m from the racer, so the racer's own turning circle never closed (`tools/qa` traces: the line between them turned 16 and 20 rad per 10 s). Now everything moves along the line between them.
  - *The Titan* strides straight in when the racer is more than 44 m beyond its reach, bounds in from further (`HOP`), and otherwise plants its feet and faces the racer. A ram drives it back: it gives ground with a low bound along the line of the blow (`recoil`, to about 42 m off, out to the side when its back is to the wall), so the next ram is a run-up and not a nudge on the spot. It steps out of a charge it sees coming (`EVADE`, `_chargedAt`: a racer driving straight at it at more than 14 m/s, about a second away; never the first ram, never a dash, at most every 6.5 s) and answers at once with a charge of its own (`counter`).
  - *The core car* jousts (`JOUST`): it charges from at most 90 m, runs on until it is 55 m beyond the racer, and a miss leaves it open for 3.2 s down the rink, where it can be run at in a straight line. It then turns and comes again. Only with the racer within 34 m does it first make room, straight away from them or across the middle when cornered (`_runOut`). It never jinks out of the racer's ram: attacking it is not meant to be hard (owner, 2026-12).
  - *Meeting it head on.* A dash into the Titan's charge or the core car's charge breaks the charge (`_clash`): the blow counts 1.5 times (`CLASH`), the boss is thrown back and left with its guard down for 2.2 s. The tips for both charges say so.
  - With the longer exchanges the forms have more health (520 and 400) and the Titan attacks a little sooner (`gap` 1.2 to 1.8 s). Casual bot on Normal: 12 wins in 48 (11 in 48 before), wins with about 20 s left.
- **The Titan before its change** (`05q_final_duel.js`) is a walker. Its bounds are `_startHop` and `_updateHop` (a short crouch, a jump, a thump and frost on landing). Its signature is the **pounce** (`LEAP`, `_startLeap`, `_updateLeap`): it coils right down with its arms swept back for 0.8 s while a red circle follows where the racer will be, bursts off the ice, hangs over the racer for a beat with its arms up, and dives on the circle (`_pounceAt`: up in the first third, down faster and faster). The circle locks 0.45 s before it lands. Leaving it, being in the air or rolling (◀◀ or ▶▶) is safe. It opens the fight, comes back at least every third attack (`sincePounce`), and springs twice in a row below 70% health and three times when enraged (`pounces`); a hit ends the chain. The ice stays broken for a few seconds over exactly the ground that was under it (`_scarAt`), and a missed pounce leaves its guard down for 2.1 s. In the air and during its charge it cannot be rammed (`outOfReach`). The chase camera drops back and looks up while it is over the racer (`camPounce`, `CAM`).
- **What a blow costs** is one table, `FinalDuel.HIT` (pounce 1.5 hearts, charge, beam and ram 1.15, spikes 0.75, mine 0.5, before the late stages' own factor). `_bite` caps a blow at half the ride's hearts and eases it by 10% for each loss in a row. A ram while its guard is down counts double (`OPENING`), so the way to win is to dodge and hit back.
- **Each blow does its own thing to the ride** (`FinalDuel.BLOW`, `_struck`): the pounce flattens it and squirts it out from under, turning; a charge carries it along (`_driven`); the beam sweeps it aside and leaves ice on it while it is slowed (`_frostTick`); spikes toss it up; an icicle hammers it down and goes to pieces on it. The sound and sparks come from `Impact.hit`, the edge of the screen burns red on the side the blow came from (`ScreenFlash.from`), and the line on screen names the attack. The freeze and the flash belong to a racer who was hit: the boss's own landings, take-offs and beam only shake the ground (`_rumble`). `tools/qa/duel_hits.py` plays every blow, and checks that one pounce from full health never ends the run, on any difficulty or ride.
- **The boss's blows are sharp and heavy; hitting the boss is not made harder** (owner, 2026-12). Sharp is in the timing, never in a shorter warning: the charge stops turning for the last 0.2 s of its aim (`LUNGE.set`), then leaves at twice the racer's pace and eases to it (`LUNGE.burst`, `LUNGE.end`: the same ground as before in 0.85 s); the pounce hangs until the last third of its flight and then drops (`LEAP.dive`, after the circle has locked); the core car is at charge speed from its first frame (`JOUST.burst`). Heavy is `_slam(x, z, r, w)`: where the boss or its ice comes down, one stone-on-stone `Impact.hit`, a ground shake by distance, and a racer on the ice just outside the blow heaved away and slowed, never hurt. A charge that misses goes by with a gust and a shove to the side, once (`_windPast`), throws up ice along its way and digs in where it stops; the beam kicks the Titan back as it fires. The blows cost more (`HIT`), and that is where the fight's difficulty is set, with the forms' health; the core car no longer jinks out of a ram. Casual bot on Normal: 13 of 48 runs won.
- **Marks on the ice use `_onIce`.** The sheet ice has a depth offset, and marks without a larger one were drawn under it: the pounce's red circle, the cracks before the spikes, the icicles' shadows and the beam's fan could not be seen at a distance.
- **No spreading rings** (owner, 2026-12). The stamp attack with its freezing ring is gone, and so are the shock rings of blows, landings and dashes everywhere: `FXPool.spawnGroundKick` throws up dust (white on ice) instead. The sonic special of three city monsters is a crescent blade flying at the racer (`MonsterKit.SONIC`).
- **Its body bends in the vertex shader** (`_legRig`, `uBody`): the trunk curls and the arms swing round the shoulders by the poses in `POSE`; the ice slabs follow (`_bodyPose`). The model has no skeleton, so a new pose is a new row there.
- The sim bot (expert, parts 2, step 14) wins 2 of 10 with the car and 1 of 10 with the hippo on the first try, against 5 and 1 of 10 before (2026-12).
- The **frost beam** (`BEAM`) is in both halves of the fight. It warns for 1.4 s: light at its chest, a rising whine (`_chargeUp`) and a red fan on the ice over the whole arc (`_fanPose`). It then fires a little to the racer's right and turns to their left through about 86 degrees in 1.8 s. `tools/qa/duel_moves.py` plays these through the real loop on a phone-sized page and checks the beam's screen direction.
- **Ending thaw.** `ThawCine` (`05zc_campaign.js`, mode `endingThaw`) runs between the ending scene and the tour, 10.5 s (owner, 2026-12: a grand return of the world from the ice). The camera starts close under the Antarctic, where the Titan fell: the cracks of the whole sheet light up gold (`glow`), then the ice breaks away along one ragged, burning front that runs from there over the globe to the far side (`front()`, radians from `origin()`; the shader's `uThaw`, `uThawC`, `uGlow`), about 1,800 shards flying off it (`_fragments`), while the camera rides up round the globe with it and the globe turns. The circles round the freed cities stay as the journey left them. When the front has passed everything (`GONE`, 6.3 s) the sheet goes in a flash, a soft light stands round the edge of the world (`corona`, no ring), golden motes rise, the chord opens, and the camera draws back to the whole globe; the caption comes at 7.6 s. The globe is lit from beside the camera for the cinematic (from under the pole the lobby's light left it black) and the lights are put back at the end. A tap skips it after the first 1.5 s (the tap that was still closing the story used to skip it unseen). It is entered through the ending session's `step` and released in `RUN_RELEASES`. While it plays it sets the ice uniforms itself (`Chapter._thaw`); afterwards the globe is the healed one, with no ice.
- **Ending.** The credits header reads WORLD HERO, and the co-driver's line "All cities saved! You are the world's hero!" (`fe_world_hero`, Kore voice, re-recorded with Gemini) opens the credits in place of the old "world champion" one. The credits button skips to the thank-you card, which has no buttons and reloads to the title after `THANKS_RETURN_MS` (9.5 s).
- **City Drive** tops out at `DRIVE_SPEED_MULT` (0.6) of every race speed, dashes included (about 105 km/h for the car). It plays its own tune in every city, `assets/music/city_drive` (a Lyria recording, about 100 s, trimmed so its fade-out runs over its fade-in and the loop has no gap; `tools/music/drive_theme.py` renders the earlier MIDI stand-in and overwrites the file, so run it only to go back to that), and the breeze layer is fuller, brighter and slower to swell, drifting from side to side, while the low wind rumble is halved.

## Game feel, camera, performance and the save format (2026-12)

Applied after an audit against six game-development skills (save systems, performance, audio, game feel, camera, physics tuning).

- **Sound:** music dips are held together (`duckMusic` keeps the deepest dip until its own end), so a short hit dip no longer lets the music swell under a voice line. A sound started more than three times within 50 ms is not stacked (`SfxBank.STACK`).
- **Frame rate:** every per-frame ease uses `followK(rate, dt)`, which matches the 60 fps tuning and moves the same share per second at 30 fps. Before, cameras and steering were stiffer on slow phones.
- **Hits:** `FeelFX.feedback(tier)` sizes a hit from one table (light, medium, heavy, finisher: trauma, roll, freeze, vibration). Freezes are capped at 0.15 s (`PhysicsArena.freeze`). Camera shake is summed sines laid on after the follow (no buzz, no drift into the follow). Options has 흔들림과 번쩍임 줄이기 (`Comfort`, on by default when the device asks for reduced motion).
- **Camera:** `CameraClear` shortens the chase distance at once when a building is between the car and the camera, and eases back out. On a 30 s Seoul drive the camera was inside a building in 58 of 1739 frames; now none.
- **Shadows:** `ShadowCasters.trim` stops casters too small (under 0.35 m, about 2.5 shadow texels) or too flat on the ground to show. Draws a frame: Seoul 406 to 340, Paris 399 to 316, Rome 455 to 418, no visible change. Static batching and instancing were already in place; shaders used in play were already compiled at the chase start (no new programs during a test run with items, skills and hits).
- **Save format:** `SaveStore` (in `05h_cloud_save.js`) stamps the save with a version (`globerun_save_v`), upgrades older saves in order, keeps the save the game opened with as a backup (`globerun_save_backup`) and puts back any value that no longer parses (same tour only), and never changes or writes over a save, local or cloud, made by a newer version of the game.

## Offline copy: only changed files are downloaded (`sw.js`, 2026-12-23)

`scripts/build.js` writes two lists into `sw.js`: `CORE` (fetched ahead, so the web version works offline) and `LATER` (music, maps, landmarks, traffic and monster bodies, kept when first loaded), each file with the first ten hex digits of its SHA-1. Files are cached under path and hash in one cache, `globerun-files-1`, that lives across versions. A new deploy fetches only files whose hash is not there yet, an update that was cut off goes on where it stopped, and the old version of a file goes once the new one has arrived. The page, `firebase-config.js` and the manifests stay network first. What arrives is stored under the hash of what it really is, so a proxy that still serves the old file cannot pass it off as the new one.

Before, one cache per build was thrown away on every deploy: a simulated deploy that changed three voice clips fetched 604 files (23.7 MB); now it fetches those three and the list. A page-only change leaves `sw.js` as it was. Tests: `tools/qa/unit/offline.cjs`. The Android app does not use the service worker.

## Mobile fit (2026-12, game-ui skill)

- `viewport-fit=cover`: the Android app draws into the camera cutout (`LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES`), and without it every `env(safe-area-inset-*)` reads 0. The pause corner, the monster-intro and replay bars, the mount-pick arrows, the radio line, the training arrow and the garage panel now keep clear of the cutout too.
- Touch targets: small controls (pause, SKIP and RESULTS, option toggles, city chips, garage and poster buttons, passport close) answer over at least 38 x 38 px and up to 44, through an invisible pseudo-element; they look the same. Before, the pause button answered over 33 x 33 px and option toggles over 24 px of height.
- No backdrop blur over the game: the scene keeps drawing behind a modal, so the blur was redone every frame. A darker scrim replaces it (options, result poster, garage, mission banner).
- `tools/qa/touch_targets.py` checks all of this on the main screens with a cutout emulated on both long edges.

## Save schema (2026-12)

About 40% of the 92 bug fixes merged in 2026 were about saved data: a damaged map or queue, progress lost in a merge between tabs or with the cloud, an old tour's value in a new tour. Each was fixed in its own module, so the next module had the same bug. Now:

- `SaveStore.SCHEMA` (`src/05h_cloud_save.js`) declares every key the game stores: scope (tour, life, device), kind (json, text), whether New Game removes it, and whether it merges as a union.
- Each structured key has one join, bound by its owner (`SaveStore.bind`): ProgressMaps (best times, cities won, stars), SpecialStages, Parts, GameMode, Story, Journey, TourStory, Trophies, PaceBook, FirstRun hints. Reading (`SaveStore.read`, `peek`, `local`) and writing (`SaveStore.write`) go through SaveStore, which applies the tour rule in one place. The boot repair also knows from the schema which keys hold JSON.
- One table-driven test checks the same laws for every key with two valid fixtures each: a join never throws, its result is stable, a copy with any one field damaged (every field, ten kinds of bad value, prototype-named extras) changes nothing, and union keys give the same result in any order.
- The laws found four latent bugs, now fixed: the tour log kept entries for stages or rides that do not exist and absurd counts, story marks were kept for scenes that do not exist, any non-empty value counted as an earned trophy, and a far-future time stamp in the pace book would win every later merge.


## Chase start, graphics tier, ending clips, lobby stop (2026-12-23)

- **The chase starts with the monster ahead.** The player keeps driving through WARNING (2.2 s) and through the rolling 3-2-1, so a player who just followed the road had the monster behind the car at GO in 13 of 15 cities. `StageFlow._monsterDownTheRoad` now places it when the countdown opens (the rampage cut hides the move): on the road the car is on, `START_GAP` (45 m) past what the rolling count covers, facing away. `_roadAhead` follows the straightest way on the main network and falls back to the best road spot in front of the car. Same measurement after: ahead in all 15 cities when the count opens, 12 of 15 at GO (the other three left the road or hit a boost pad during the count). `sim.py` starts its chases without `StageFlow`, so its win rates do not include any of this.
- **Automatic graphics recover.** The tier only ever went down: a rise needed more than 77 fps, which a 60 Hz screen never shows, and phones never rose at all. After `RAISE_AFTER` (25 s) of smooth driving (55 fps or more) `RenderFX` goes one tier up at the next screen without driving, never above the tier the device starts with. A rise that drops again within a minute of driving doubles the wait.
- **Ending clips.** The recorded takedown was opened only when the drive ended and dropped if it had not started within 3 s; under load it took 2.7 s, which is why `campaign.py` lost `tour_plays_clip` now and then. `EndingTour._cueClip` opens it while the drive plays, so it starts at once, and it has 6 s.
- **Lobby stop.** Leaving a won run's result card for the globe selects the stop the card announced (`nextStopAfterWin`, bonus stages too); later the lobby opens on the city drawn for the last win.
- **Monster badge.** `radarSpot` keeps the off-screen badge on the left or right edge at mid-height. Behind the car it used to sit on the road beside it on a phone.
- **Monster gauge.** `stepBossGauge` runs on time; the red chunk drained at half speed at 30 fps.

## Weight, chase and solid bodies pass (2026-12-25)

- **The Titan was missing.** `MountPick.open` moved the monster from `world.boss` to `StageFlow.boss`, and `BonusRunner.start` looked only in `world.boss`, so the escape ran with no Titan whenever the ride pick came first (a retry skips the pick and worked). `StageFlow.holdBoss()` is now the only place that takes the monster off the street, and the city build clears it. `escape_view.py` goes in through the ride pick.
- **Rams sound like weight.** Measured at the output (dB in 30-110 / 110-350 / 350-1200 / 1200-3500 / 3500+ Hz): the crash of early December -21/-24/-23/-30/-35, the one before this pass -22/-21/-21/-25/-30 (5 dB too much on top: an empty can). Now the blow (`Impact.of(...).weight`: `lowboom`, `punch_heavy`) sits under every firm hit, the steel is halved and duller, and a normal ram uses `imp_slam`.
- **Engine.** It was cut by 14 dB on 12-24. Now about 5 dB up, still under a ram; it revs through the gears (`SoundStudio._gear`), opens up under throttle, and bangs in the pipe on lift-off from recordings. Music +2 dB to keep up.
- **The end of a push.** A grind that runs at least three ticks ends with a heave: the monster is thrown down the road, the ride springs back 13.5 m/s, one heavy crash. No hit-stop.
- **The hunt** (`TensionFX.hunt`, 0..1): behind the monster, at speed and closing. It opens the view, brings the music's low end and air forward, raises the monster's engine, and gives up to 3% speed in its wake. The monster eases off with distance gradually (58 to 112 m) instead of in two steps.
- **Solid bodies.** Vehicles collide as boxes of their drawn size (a tram is 13 m), and nothing opens during a hit cooldown (`vehicleTouch`, `holdOut`).

## Speed, damage steps and heavy traffic pass (2026-12-25)

- **Damage comes on slowly.** Nearly every ram used to land at the strongest dent (2.4), however healthy the monster was. Now the depth and the limit of a dent scale with the health lost (`CrumpleEngine.give`, 0.2 to 1), the limit is 9.5% of the body length (was 12%), and the first piece of armour falls at 62% health (was 78%).
- **`MonsterWounds`** (`05y_impact_feel.js`) remembers up to four places that were hit and shows the state there: scratches, a wisp of smoke at 18% lost, grey smoke and a hanging panel at 38%, dark smoke and a second panel at 62%, fire and a limp at 80%.
- **Smoke** is a billboard with a cloud picture (`FXPool._smokeTex`) instead of a see-through ball, for every puff in the game; it thins out right in front of the camera.
- **Buses and trams.** Measured head-on at 137 km/h (time to get past): bus never within 6 s, now 1.3 s; tram 2.0 to 4.5 s, now about 1.05 s. The ride is turned round the nearer corner, the bus is shoved, the tram sways. A dash now smashes cars aside with every ride (buses only with the heavy ones or MAX dash).
- **Speed.** The view runs from 60 to 90 degrees with speed (was 63 to 87, linear), the camera drops nearer the road, falls behind under power and catches up under the brakes; edge blur starts at 62% of top speed; lamps and poles go by with a rush of air on their side.
- **A ram** lifts the monster off its springs and tips it away from the blow for a moment (drawing only). No hit-stop.

## Light, limbs and the rider's weight (2026-12-26)

- **Key light.** The sky still shows the sun at the city's real hour, but `SunRig` never lets the light itself come in below 40 degrees or
  closer than 58 degrees to the line of the starting street. A winter morning used to light a street flat with shadows too long and faint to see.
  The sun is stronger (`KEY_LIGHT`) and the sky fill weaker (`SKY_FILL`), so a shape has a lit side and a shaded side.
- **Shadow map.** 95 / 76 / 60 m each way (high / medium / low; was 140 / 110 / 85) and shifted ahead of the ride, so it reaches as far
  ahead as before with finer texels. It moves in whole texels.
- **`LookShading`** edits three's fog and light chunks once, before any material compiles: less sky light at the foot of walls and under
  bodies, a haze that warms toward the sun, and an outline of sky light on materials marked by `lift()`. No extra pass.
- **`GroundContact`** is one instanced mesh per city: a patch under every tree, the ride, the monster and nearby traffic.
- **`MonsterLimbs`** replaces the one grey wheel and the box-and-stick leg every monster shared: 13 wheels and 5 legs, two draw calls a wheel.
- **`RiderBody`** gives the hero's trunk springs: lean, twist, tuck, rise, landing, blows. The hands follow the grips from the new pose.
- **Street vehicles** (city car, bus, themed traffic) are built on `makeRoundedBodyGeo`: a rounded body that shades smoothly and still
  crumples, with a cabin, glass, wheel arches and round lamps. The black outline and the old blob shadow are gone.
- Cost at medium in software rendering, same frame: Paris 262 to 288 ms, Tokyo 231 to 242, Seoul 222 to 218; draw calls 465 to 457,
  317 to 279, 255 to 228; triangles 8 to 11% more.
- `leak_cycles.py` counts every geometry in the scene plus those left behind outside it. The renderer's own count rises with whatever the
  ride happens to drive past and failed the check with nothing leaking.

## A smooth first ride, and trees that forgive (2026-12-26)

- **Stutter in the free ride.** After the ride pick, a free ride made 55 shaders in Tokyo and 56 in London, each when something new came into
  view, with 17 MB of pictures. `StageWarm` makes them while the ride is picked (3 objects with a new shader or picture, or 16 others, a frame;
  about 100 frames in all). A quick pick waits once, before the ride moves. One shader is left in the free ride, with 4 MB.
- **Every shader was made twice.** The fog and the sky light were tied to a list of modes that left out the ride pick, so the first picture of a
  city was drawn without them and every shader made again a moment later. They now go with `cityWorldGroup.visible`.
- **Trees and planters.** Trees stand 4.6 m from the road's edge (was 3.1), clear of other roads by 2.9 m (was 1.4) and never in a building. A
  tree turns the ride aside, takes less speed than a wall and costs no hearts. A planter is knocked over.
- **The same in every city.** Of the roadside 2 to 3 m off the road, trees blocked 3.9 to 7.9% across the 15 cities and now block 0.1 to 0.5%.
  With shelters, gantry posts and railings it went from 4.7 to 9.9% down to 0.7 to 1.8%. All of it comes from the one road builder, and
  `collision_audit.py` fails if any city goes over 1% (trees) or 2.5% (all). The number of trees is the same or up to 4% lower.

## The tour jet (2026-12-27)

- The flight between two cities (`StageTransit`) had a jet of six primitives that was off the screen or behind the card for much of the way.
  It is now a modelled airliner (`_makePlane`: lathed hull with painted livery, swept wings, turning fans, blinking lights).
- **View** (`_view`): the whole globe at take-off, where the ice of the freed city breaks; beside and then behind the jet on the way; the whole
  globe again at landing, from the exact place `GlobeDive` starts at. The city levers go down before it takes off and rise again in
  `GlobeDive`, so it meets none of them (owner, 2026-12).
- **Motion**: it climbs, banks, descends into the city, and circles over it while the map is still loading. Two contrails replace the dashed line;
  the path is appended to one buffer of `TRAIL_MAX` rows and the shader ages it. Clouds and the jet's shadow are made per flight, dropped in `_end`.
- On a phone held sideways the card is one low strip.
- **START and DRIVE on the globe fly too** (owner, 2026-12-27): `flyIntoCity` sends the jet from the city last visited (`StageTransit.comesFrom`), with
  a card that only names the city. The first dive of a new tour, a retry and the training ground go straight in through `launchDiveIntoCity`.

## Design principles pass (2027-01-01)

From a list of twenty game design principles the owner picked out. Most were in the game already (one gauge for the dash and the roll, the combo clock, the retry cushion, telegraphed attacks, the item box without blanks, the pace line against the best run). These were missing:

- **Back in at once.** See 재도전 in 4.6.1.
- **So close.** The result card of a lost try has a white notch on the monster's health bar where the best of the tries before it got to (`RetryCushion.reach`, this tour only), and says so when this one got further. A wreck with 20% or less left says "so close" too.
- **The dangerous line pays three times.** Brushing past a car coming the other way fills the gauge by three times the share of one going the same way. The safe lane pays as before.
- **Rings in hand.** In Ring Rush the rings of the running chain are only in hand (`RingRush.held`). Every tenth in a row puts them away with two on top, letting the chain run out puts them away too, and a blow spills them over the road. A goal once reached stays reached.
- **Hyper Warp counts itself out.** Its last 1.5 s are three beats (glint, falling tone, a tick in the hand), so the ride can get back over a road.
- **Shots are announced 0.6 s ahead** (0.4 s before).

Left out on purpose: three-card choices and item synergies (parts are bought for good in the star garage), a ghost car (the monster roams differently every run), a shrinking arena in the final (its balance is tight, and it would need its own pass), a two-second wait on the item box (it would cover the road in a chase).
