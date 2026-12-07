# Firebase 클라우드 저장 설정 가이드

GlobeRun은 진행 상황(클리어한 도시, 최고 기록, 다음 도시, 훈련 완료 여부)을 먼저 기기(localStorage)에 저장합니다. Firebase를 연결하면 로비 상단에 **☁️ 로그인** 버튼이 나타나고, 구글로 로그인한 사용자는 어느 기기에서든 이어서 플레이할 수 있습니다. 설정하지 않으면 버튼이 보이지 않고 게임은 기존처럼 기기 저장만으로 동작합니다.

로그인하면 기기와 클라우드의 기록을 합칩니다. 어느 쪽에서든 클리어한 도시는 모두 남기고, 최고 기록은 더 빠른 값을 남깁니다. 이후 변경은 1.5초 뒤에 자동으로 저장되고, 앱을 백그라운드로 보내면 바로 저장합니다.

## 1. Firebase 프로젝트 만들기

1. https://console.firebase.google.com 에 접속해 **프로젝트 추가**를 누릅니다.
2. 프로젝트 이름(예: `globerun`)을 정합니다. Google 애널리틱스는 꺼도 됩니다.

## 2. 웹 앱 등록하고 설정값 받기

1. 프로젝트 개요에서 **웹(`</>`)** 아이콘을 눌러 앱을 등록합니다. 닉네임은 `GlobeRun Web` 정도면 되고, Firebase Hosting은 체크하지 않습니다.
2. 화면에 나오는 `firebaseConfig`에서 다음 네 값을 복사해 둡니다: `apiKey`, `authDomain`, `projectId`, `appId`.

## 3. 구글 로그인 켜기

1. 왼쪽 메뉴 **빌드 > Authentication > 시작하기**를 누릅니다.
2. **Sign-in method** 탭에서 **Google**을 선택해 사용 설정하고, 프로젝트 지원 이메일을 고른 뒤 저장합니다.
3. **Settings > 승인된 도메인**에 `hyoungshick.github.io`를 추가합니다. 이 도메인이 없으면 로그인 창이 `auth/unauthorized-domain` 오류로 닫힙니다.

## 4. Firestore 데이터베이스 만들기

1. **빌드 > Firestore Database > 데이터베이스 만들기**를 누릅니다.
2. 위치는 `asia-northeast3 (서울)`을 권장합니다. 위치는 나중에 바꿀 수 없습니다.
3. **프로덕션 모드**로 시작합니다.
4. **규칙** 탭에 아래 내용을 붙여 넣고 **게시**합니다. 로그인한 사용자가 자기 문서(`players/{uid}`)만 읽고 쓸 수 있게 하는 규칙입니다.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /players/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## 5. 게임에 설정값 넣기

저장소 루트의 `firebase-config.js`에 2단계에서 복사한 값을 넣고 커밋합니다.

```js
window.GLOBERUN_FIREBASE = {
  apiKey: 'AIza...',
  authDomain: 'globerun-xxxx.firebaseapp.com',
  projectId: 'globerun-xxxx',
  appId: '1:1234567890:web:abcdef'
};
```

웹용 Firebase 설정값은 원래 공개되는 값이라 저장소에 올려도 됩니다. 데이터 보호는 4단계의 보안 규칙이 담당합니다. 값만 알려 주시면 제가 넣어서 커밋해도 됩니다. 이 파일은 서비스 워커가 네트워크를 먼저 확인하므로, 배포 후 한 번 새로 고치면 반영됩니다.

## 6. (권장) API 키 사용처 제한

https://console.cloud.google.com/apis/credentials 에서 같은 프로젝트의 **Browser key**를 열고, **애플리케이션 제한사항**을 **HTTP 리퍼러**로 바꾼 뒤 다음 항목을 추가합니다.

- `https://hyoungshick.github.io/*`
- `http://localhost/*` (로컬 테스트용)

## 동작 확인

1. 배포된 사이트에서 로비 상단의 **☁️ 로그인**을 누르고 구글 계정을 고릅니다.
2. 버튼이 `✅ 이름`으로 바뀌고 "진행 상황 동기화 완료" 안내가 뜨면 성공입니다.
3. Firestore 콘솔의 `players` 컬렉션에 사용자 UID로 된 문서가 생깁니다.
4. 로그아웃은 같은 버튼을 두 번 누르면 됩니다. 로그아웃해도 그 기기의 기록은 그대로 남습니다.

## 저장되는 데이터

`players/{uid}` 문서 하나에 다음 필드만 저장합니다.

| 필드 | 내용 |
| --- | --- |
| `cleared` | 클리어한 도시 ID |
| `records` | 도시별 최고 기록(초) |
| `lockedNext` | 다음 출격 도시 |
| `training` | 훈련 완료 여부 |
| `lang`, `mount` | 마지막 언어와 탈것 |
| `name` | 구글 계정 표시 이름 |
| `updatedAt` | 서버 저장 시각 |

## 문제 해결

| 증상 | 원인과 해결 |
| --- | --- |
| 로그인 버튼이 안 보임 | `firebase-config.js` 값이 비어 있거나 배포 전 캐시. 새로 고침 |
| `auth/unauthorized-domain` | 3단계의 승인된 도메인에 `hyoungshick.github.io` 추가 |
| `permission-denied` | 4단계 규칙이 게시되지 않았거나 문서 경로가 다름 |
| 팝업이 막힘 | 게임이 자동으로 리디렉션 방식으로 다시 시도함. 브라우저 팝업 차단 해제 시 더 빠름 |
