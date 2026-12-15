# 🌍 GlobeRun: Monster Chase Racing

🎮 **Play Live in Browser (HTTPS):** [https://hyoungshick.github.io/globerun/](https://hyoungshick.github.io/globerun/)

- **Studio:** HERSOFT
- **Creator / Solo Game Planner (1인 기획자):** Hyoungshick Kim

실제 지도 데이터로 만든 세계 15개 도시(서울 광화문, 부산 해운대, 도쿄, 상하이, 파리, 런던, 뉴욕, 로마, 샌프란시스코, 싱가포르, 두바이, 카이로, 케이프타운, 리우, 시드니)에서 도시의 상징물이 변한 몬스터를 쫓아가 들이받는 3D 추격 레이싱 게임입니다. 처음부터 엔딩까지 한 편의 이야기로 이어집니다.

## 주요 특징
- **15개 도시와 15종 몬스터:** 실제 도로망과 랜드마크, 현지 시각과 날씨, 도시별 전용 배경음악과 추격 중 사건
- **탈것 4종:** 스포츠 오픈카, 로드 자전거(2단 점프, 좁은 골목 지름길), 수륙양용 하마(수영), 벨로시 공룡
- **쫓고, 피하고, 들이받기:** 점프, 대시, 구르기와 게이지 MAX 대시로 나가는 탈것별 기술
- **보너스 스테이지와 최종 결전:** 링 러시, 몬스터 그랑프리, 그리고 이야기의 끝
- **쉬움, 보통, 어려움 난이도 / 별로 강화하는 정비소 / 세계 여행 여권과 업적 16개**
- **웹(PWA)과 Android(Capacitor):** 키보드와 터치 조작 지원

개발 문서는 [DEVELOPMENT.md](DEVELOPMENT.md), 스토어 등록 자료는 [docs/store/PLAY_STORE_LISTING.md](docs/store/PLAY_STORE_LISTING.md)에 있습니다.

## 추후 iPhone (App Store) · Android (Google Play) 빌드 명령어

```bash
npm install
npm run mobile:init     # ./www 동기화 및 ios/ · android/ 네이티브 프로젝트 생성
npm run mobile:sync     # 웹 코드 업데이트 반영
npm run ios:open        # Xcode 열기 (iPhone 배포)
npm run android:open    # Android Studio 열기 (Google Play 배포)
```

© HERSOFT · Hyoungshick Kim. All rights reserved.
