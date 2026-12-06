# GlobeRun 개발자 및 AI 에이전트 유지보수 가이드 (DEVELOPMENT.md)

- **프로젝트명:** GlobeRun — 3D World Monster Chase
- **스튜디오 / 기획·개발:** HERSOFT / Hyoungshick Kim (1인 기획자)
- **라이브 서비스 URL:** `https://hyoungshick.github.io/globerun/`
- **GitHub 저장소:** `https://github.com/hyoungshick/globerun`
- **지원 플랫폼:** 데스크톱·모바일 웹 브라우저(PWA), iOS(App Store · Capacitor), Android(Google Play · Capacitor)

본 문서는 **인간 개발자**와 **AI 코딩 에이전트**(Gemini, Claude Code, Cursor, GitHub Copilot 등)가 프로젝트의 구조, 물리·사운드·AI 수식, 상태 머신, 확장 절차 및 런타임 안전 수칙을 빠르게 파악하고 안전하게 기능을 개선할 수 있도록 작성된 기술 명세서입니다.

## 1. 아키텍처 개요 및 빌드 구조

GlobeRun은 별도의 백엔드 서버나 유료 API 키 없이 정적 파일 호스팅(GitHub Pages)과 모바일 WebView(Capacitor)에서 즉시 구동되도록 설계된 **무서버(Zero-Backend) 클라이언트 완결형 3D 웹 아케이드 게임**입니다.

- **단일 배포 번들 (`index.html`):** 프로덕션 환경에서는 모든 HTML UI, CSS, 3D 절차적 에셋, 물리·게임 루프, Base64 인코딩 오디오(BGM 7종 + 영어 중계·응원 음성 26종)가 단일 `index.html` 파일(약 1.98MB, 12,326줄)로 통합되어 동작합니다.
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
| `05_openworld_signs_agents_items.js` | 2,154줄 / 105KB | 7,142 | `world`, `buildCityOpenWorld`, `fetchRealOsmOpenWorld`, `updateRunawayBossAI`, `shatterBossIntoPieces` | ArcGIS 위성 타일 매핑, OpenStreetMap Overpass 실시간 도로망 파싱 및 오프라인 블루프린트 폴백, 시민 차량·트램·보행자 스폰, 보스 주행·회피·무기·산산조각 파괴 |
| `06_live_api_gameloop_bootstrap.js` | 3,030줄 / 143KB | 9,296 | `app`, `syncLiveCityWeatherAndTime`, `onBossBustedVictory`, `renderSpeedStreaksAndPopups`, `tick`, `bootstrap` | 전역 런타임 상태(`app`), Open-Meteo 실시간 현지 시각·날씨 동기화, 랜덤 월드 투어 잠금, 4막 매트릭스 불릿타임 피날레 카메라, 2D HUD 오버레이 렌더링, 60FPS 메인 루프 및 입력 바인딩 |

루트 디렉터리의 배포·모바일 구성 파일은 다음과 같습니다.

- `manifest.json` / `sw.js` / `icons/`: 가로 모드 전체 화면 PWA 설치 매니페스트, 오프라인 캐시 서비스 워커, 앱 아이콘(`192px`, `512px`) 및 소셜 공유 배너(`og-banner.png`).
- `capacitor.config.json` / `package.json` / `scripts/sync-mobile.js`: `com.hersoft.globerun` 번들 ID 기반 iOS(Xcode) 및 Android(Android Studio) 네이티브 앱 래핑 설정.
- `scripts/build.js`: `src/` 모듈들을 결합하고 모바일 Safe-Area·PWA 메타 태그를 주입하여 `index.html`을 생성한 뒤 `node --check` 문법 검증을 자동 수행하는 빌드 스크립트.
- `privacy.html`: App Store Connect 및 Google Play Console 제출용 개인정보 비수집 명시 페이지.

## 3. 게임 상태 머신(`app.mode`) 및 60FPS 루프 흐름

메인 루프 `tick(nowMs)`(`06_live_api_gameloop_bootstrap.js`)는 `app.mode` 문자열을 기준으로 현재 프레임의 카메라, 물리, AI, 후처리 렌더링을 분기합니다.

```mermaid
flowchart TD
    Globe["globe (3D 지구본 로비 · 도시/탈것 선택)"] -->|"START 클릭: launchDiveIntoCity()"| Diving["diving (우주 -> 대기권 줌인 전환)"]
    Diving -->|"diveProgress >= 1.0"| Intro["bossIntro (2막 컷신: 빌런 난동 -> 내 탈것 부르릉)"]
    Intro -->|"4.35초 경과 또는 클릭/Space"| Driving["driving (실시간 60초 추격전 · 물리/충돌/AI)"]
    Driving -->|"깊은 물 진입 (하마 제외)"| Respawn["respawning (0.48초 도로 위 안전 복귀)"]
    Respawn --> Driving
    Driving -->|"하트 0 또는 제한시간 0초"| StageClearLose["stageClear (패배 결과 포스터 · 재도전)"]
    Driving -->|"보스 HP 0 또는 교량 링아웃: onBossBustedVictory()"| Takedown["finalTakedownCam (4막 5.65초 매트릭스 불릿타임 피날레)"]
    Takedown -->|"17개 전 지역 최초 올클리어 시"| Ending["endingCredits (HERSOFT 엔딩 BGM & 크레딧)"]
    Takedown -->|"일반 스테이지 클리어 시"| StageClearWin["stageClear (3스타 승리 포스터 & 다음 랜덤 출격지 배정)"]
    Ending -->|"닫기"| StageClearWin
    StageClearWin -->|"다음 지역 출격"| Diving
    StageClearLose -->|"재도전"| Diving
    StageClearWin -->|"지구본 복귀"| Globe
```

### 4막 매트릭스 불릿타임 피날레(`finalTakedownCam`, 총 `5.65초`) 타임라인
마지막 일격으로 보스 체력이 `0`이 되면 즉시 결과창을 띄우지 않고 `onBossBustedVictory()`가 아래 4막 시네마틱 시퀀스를 연출합니다.

1. **제1막 (`0.00s ~ 1.35s`, `0.34x` 슬로우 모션 — 충돌 직전 돌격):** 보스를 아직 파괴하지 않은 상태로 충돌 지점 `4.4m` 뒤에 배치하고, 플레이어를 `21.5m` 뒤에서 풀 부스트 화염과 함께 돌격시키며 측면 저각 트래킹 카메라가 추격해 들어갑니다.
2. **제2막 (`1.35s ~ 2.85s`, `0.042x` 초저속 불릿타임 — 격돌 및 300도 회전 카메라):** 접촉 순간 `playMatrixBulletTimeDrop()`과 함께 차체가 찌그러지고 에메랄드·시안 파동 링(`app.matrixRings`)이 퍼지며, 정지된 불꽃·파편 주위를 3인칭 카메라가 S-커브로 약 302도 공전합니다.
3. **제3막 (`2.85s ~ 4.22s`, `0.28x` 폭발 슬로우 — 산산조각 격파):** `shatterBossIntoPieces(b)`와 `playCatastrophicBossShatter()`가 호출되어 보스의 실제 바퀴·관절 다리·포탑·장갑판 등 최대 38개 부품 메쉬와 26개 용융·강화유리 파편이 3D 중력·바운스 물리로 사방에 흩어지고 플레이어가 화염구를 뚫고 질주합니다.
4. **제4막 (`4.22s ~ 5.65s` — `MISSION COMPLETE` 배너 등장):** 파편이 비처럼 쏟아지는 거리 위로 `MISSION COMPLETE` 엠블럼과 승리 팡파르·여성 코파일럿 축하 음성이 재생된 뒤 결과 포스터(또는 17개 지역 올클리어 시 엔딩 크레딧)로 전환됩니다.

## 4. 핵심 서브시스템 기술 명세

### 4.1 가속·지면 마찰 물리 및 충돌 엔진 (`02`, `04`, `06`)
- **점진적 스로틀 스풀업 (`stepVehicleSpeedSmooth`):** 처음 출발 시에는 부드럽게 가속하다가 가속 키를 유지한 시간(`app.throttleHoldSec`, 최대 `6.0s`)이 길어질수록 토크 곡선(`spool`)이 상승해 최고속에 도달합니다.
- **4종 지형별 마찰계수(`surfMu`) 및 구름저항(`rollRes`):**
  - `asphalt` (일반 도로): `surfMu = 1.16` (우천/강설 시 `0.86`), `rollRes = 0.011`, 최상의 코너링 그립과 타이어 마찰음 제공.
  - `gravel` (시골·산골 자갈길): `surfMu = 0.74`, `rollRes = 0.028`, 자연스러운 랠리 드리프트 슬립 및 자갈 튀는 사운드(`playGravelPebblePing`) 발생.
  - `water` (수변·강물): 일반 탈것은 `surfMu = 0.56`, `rollRes = 0.064`로 크게 감속되며 수심 `2.45m` 이상 진입 시 하트 `0.5` 감소 후 도로로 리스폰됩니다. 단, **하마(`hippo`)**는 수륙양용(`surfMu = 1.12`, 최고 `220 km/h` 수영, 깊은 물 리스폰 면제)으로 물길에서 오히려 가속합니다.
  - `offroad` (도로 밖 잔디·모래): 바퀴형(`car`, `bike`)은 `surfMu = 0.68`로 감속·미끄러지지만, 동물형(`horse`, `hippo`, `dino`)은 `surfMu = 0.94`로 험로 기동력을 유지합니다.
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

### 4.4 외부 지오·기상 API 연동 및 무중단 오프라인 폴백 (`05`, `06`)
1. **위성 지형 타일:** `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` (`{z}/{y}/{x}` 순서 주의). 로드 실패 시 도시별 고유 지면 색상(`city.groundHex`)으로 즉시 대체됩니다.
2. **실제 도로망 그래프:** `https://overpass-api.de/api/interpreter` 및 백업 `https://overpass.kumi.systems/api/interpreter`에서 반경 도로 노드를 조회하며, 응답 지연(`3.2초` 타임아웃) 또는 오프라인 환경에서는 `buildStructuredOpenWorldBlueprint(city)`가 도시형 격자/대각선 지름길 또는 산악 헤어핀·시골 자갈길 도로망을 결정론적으로 즉시 생성합니다.
3. **실시간 현지 시각 및 기상:** `https://api.open-meteo.com/v1/forecast`로 선택 도시의 실시간 기온·강수·강설을 조회해 낮/노을/밤 조명과 비·눈 파티클, 젖은 노면 마찰계수를 동기화하며, 실패 시 `utcOffsetH` 기반 현지 시각으로 자동 계산합니다.

## 5. 기능 확장 표준 레시피 (Extension Playbooks)

### 5.1 신규 도시(18번째 지역) 및 전용 보스 추가하기
1. `src/02_wasm_and_audio.js`의 `GLOBE_CITIES` 배열에 새 지역 객체를 추가합니다(검증된 실제 위경도 `lat`, `lon`, `utcOffsetH`, `waterSide`, `floraKind`, `boss` 스펙 및 5개 `attractions` 좌표 포함).
2. 같은 파일의 `CITY_BGM_PROFILES`에 새 도시 `id` 키를 추가하고 어울리는 `asset` 키, `rate`, 한/영 테마명(`ko`, `en`), 인트로 음계(`notes`)를 등록합니다.
3. 고유 보스 외형이나 랜드마크 조형물을 커스텀하려면 `src/03_textures_globe_mascots.js`의 `KenneyKayKitFactory.makeRunawayBossVehicle(spec)` 및 `makeAttraction3D(att)` 분기에 `cityTheme` 또는 `att.kind` 케이스를 추가합니다.
4. `npm run build`를 실행하면 로비 칩, 월드 투어 총 지역 수(`GLOBE_CITIES.length`), 랜덤 투어 풀, 올클리어 엔딩 조건이 모두 자동으로 새 지역 수에 맞춰 갱신됩니다.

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

| 구분 | 반드시 지켜야 할 규칙 (Invariants & Gotchas) |
| :--- | :--- |
| **Canvas 2D 음수 반지름 금지** | `#speedFXCanvas` 및 미니맵에서 `ctx.ellipse()`, `ctx.arc()`, `ctx.roundRect()`, `ctx.createRadialGradient()` 호출 시 지연 타이머(`age < 0`)나 창 크기 `0×0` 리사이즈로 인해 반지름이 `0` 이하가 되면 브라우저가 즉시 `IndexSizeError`를 던지며 렌더 루프가 멈춥니다. 모든 반지름 인자는 반드시 `Math.max(1.5, ...)`로 감싸고 `age < 0`인 파티클은 렌더링을 건너뛰세요. |
| **랜덤 월드 투어 잠금 규칙** | 최초 1개 지역을 클리어하기 전에는 자유롭게 시작 도시를 고를 수 있지만, 1개 이상 클리어한 순간(`isRandomTourLocked() === true`)부터는 사용자 임의 지역 선택과 지구본 표면 임의 클릭이 잠기며 매 판 클리어 시 `pickRandomNextRegionObject()`가 다음 미클리어 지역을 자동 랜덤 배정해야 합니다. |
| **로비 UI 클린 정책** | 지구본 로비에 도시 텍스트 검색창(`input`)을 다시 추가하거나 지구본 바다·대륙의 빈 표면을 클릭해 임의 좌표로 진입하는 기능을 활성화하지 마세요(오직 등록된 17개 명소 핀만 유효). |
| **다이에게틱 HUD 위치** | 플레이어 체력 하트(`❤️`)와 부스트 게이지 배지는 탈것 아래가 아니라 **라이더 머리 바로 위**(`playerRoot.position.y + lookY + 1.55` 투영 좌표)에 표시되어야 하며, 보스 체력 게이지와 거리는 보스 상단 및 화면 외곽 레이더 링에 함께 표시되어야 합니다. |
| **올클리어 엔딩 크레딧 표기** | 전 지역(`GLOBE_CITIES.length`) 클리어 시 열리는 `#grandEndingCreditsModal`에는 엔딩 전용 음악(`lyria_ending_bgm`)과 함께 회사명 **`HERSOFT`** 및 1인 기획자 **`Hyoungshick Kim`** 표기가 정확히 유지되어야 합니다. |
| **브라우저 샌드박스·모바일 호환** | `alert()`, `confirm()`, `prompt()`는 WebView와 임베디드 프레임에서 차단되므로 인게임 모달만 사용하세요. `localStorage` 접근은 항상 `try / catch`로 감싸고, 오디오 재생은 반드시 최초 사용자 입력(`pointerdown` / `keydown`) 시 `SoundStudio.unlock()`을 거치도록 유지하세요. |

## 7. 빌드, 검증 및 모바일 스토어 배포 워크플로우

코드 수정 후 커밋하기 전에 아래 순서대로 검증을 수행합니다.

```bash
# 1. src/ 모듈 통합 빌드 -> index.html 생성 및 JS 문법(node --check) 자동 검증
npm run build

# 2. 로컬 정적 웹 서버 실행 후 브라우저 테스트 (http://localhost:8080)
npm run serve

# 3. Capacitor 모바일 디렉터리(./www) 동기화 (iOS / Android 빌드 시)
npm run mobile:sync
```

### App Store (iPhone) 및 Google Play (Android) 상용 출시 전 추가 권장 작업
1. **외부 CDN 스크립트 오프라인 내장:** 현재 웹 배포판은 초기 로딩 편의를 위해 `Three.js`(`r128`), `GLTFLoader`, `Cannon.js`(`0.6.2`), `Tailwind CSS`를 CDN에서 로드합니다. 모바일 앱 스토어 심사(비행기 모드 구동 테스트 포함) 전에 해당 스크립트를 로컬 `vendor/` 디렉터리로 내려받아 `src/01_head_and_ui.html`에서 상대 경로(`./vendor/...`)로 참조하도록 전환하세요.
2. **가로 모드 고정 설정:** iOS는 Xcode의 `Target → General → Deployment Info`에서 `Landscape Left` / `Landscape Right`만 체크하고, Android는 `android/app/src/main/AndroidManifest.xml`의 메인 액티비티에 `android:screenOrientation="sensorLandscape"`를 지정하세요.
3. **지도·도로 데이터 상용 트래픽 대비:** 대규모 상용 트래픽 발생 시 공용 Overpass API 호출 제한을 피하기 위해 17개 도시의 도로망 JSON을 빌드 시점에 정적 파일(`assets/roads/<city-id>.json`)로 미리 스냅샷해 두면 네트워크 지연 없이 0.01초 만에 실제 도로망이 로드됩니다.
