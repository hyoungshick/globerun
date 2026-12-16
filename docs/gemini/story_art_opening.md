# GlobeRun 오프닝 그림 통일 요청 (코어 장면, 주인공, 에코, 런던 버스)

오프닝 데모의 그림 일부가 나머지 그림과 톤이 맞지 않습니다. 아래 장면을 다시 그려 주세요.

## 작업 방법

1. 이 저장소의 브랜치 `art/opening-restyle`에서 작업해 주세요.
2. 같은 이름으로 덮어쓰고 커밋, 푸시해 주세요.
   - 스토리 그림: `assets/story/<이름>.webp`, 1600x900, webp (품질 85 정도)
   - 스토어 대표 이미지: `docs/store/feature_graphic_bg.png`, 1024x500, 글자 없이
3. 끝나면 알려 주세요.

## 기준이 되는 그림

- 톤과 그림체: `assets/story/op3.webp`, `assets/story/ed4.webp`, `assets/story/rg3.webp`
  (밝고 반짝이는 3D 카툰, 부드러운 빛, 채도 높은 색, 둥글둥글한 형태)
- 레이서와 차: `docs/story-refs/sheets/17_player-car.png`, `17b_player-closeup.png`
- 에코: `docs/gemini/refs/echo_ref.png` (청록 단발, 큰 눈, 주황과 흰색 줄무늬 유니폼, 헤드셋)
- 런던 버스 몬스터: `docs/story-refs/sheets/06_london-westminster.png` (지붕에는 대포만 있음. 게임 모델에서도 시계탑을 지웠으니 어느 그림에도 그리지 않음)

## 모든 장면 프롬프트 앞에 붙일 공통 지시

```
Match the art style of the attached reference panels exactly: a bright, glossy 3D cartoon
(like a modern animated film), soft rounded shapes, saturated colours, soft lighting, 16:9,
1600x900. Not photorealistic, not a dark painting, no gritty textures. No text, no logos, no UI.
```

## 장면별 요청

| 파일 | 지금 문제 | 바꿀 것 | 붙일 참고 |
|---|---|---|---|
| op1 | 어둡고 사실적인 동굴 그림이라 톤이 완전히 다름 | 땅속 깊은 얼음 동굴에서 크라이오 코어(보라와 청록으로 빛나는 커다란 다면체 크리스털 심장)가 금이 가며 깨어나는 장면. 귀엽게 단순화한 얼음 기둥과 고드름, 반짝이는 빛 입자. 어둡지만 무섭지 않고 신비로운 분위기 | op3, ed4 |
| op2 | 사진 같은 우주 지구라 톤이 다름 | ed4와 같은 카툰 지구(뭉게구름, 단순화한 대륙)를 우주에서 본 모습. 남극 쪽에서 차가운 청록 빛줄기가 여러 갈래로 뻗어 나가 서울, 파리, 런던 근처에 작은 얼음 반짝임으로 내려앉음. 배경은 진한 남색 밤하늘과 별 | ed4 |
| op4 | 왼쪽 에코는 카툰인데 오른쪽 레이서와 차는 사진 같은 그림 | 왼쪽 에코와 관제실은 그대로. 오른쪽 절반만 같은 카툰 톤으로 다시: 여우 레이서(시트 17b)가 게임 속 빨간 스포츠카(시트 17: 흰 줄 두 개, 둥근 노란 헤드라이트, 흰 리어 윙, 흰 롤바)에 앉아 웃으며 고글을 고쳐 씀. 배경은 밝은 카툰 도로와 하늘 | 17, 17b, op3 |
| es2 | 에코의 얼굴과 몸이 다른 그림의 에코와 다름(나이 들고 사실적) | 구도와 모니터 속 타이탄은 그대로 두고 에코만 echo_ref와 같은 모습으로: 청록 단발, 큰 눈, 둥근 얼굴, 같은 유니폼과 헤드셋. 놀란 표정 | echo_ref |
| gp1 | 런던 버스 지붕에 작은 빅벤 시계탑이 있음 | 버스 지붕의 시계탑만 지우고 뒤 관중석과 깃발을 자연스럽게 이어 그림. 대포는 남김. 나머지는 그대로 | 06 |

## 스토어 대표 이미지 (feature_graphic_bg.png)

오른쪽 런던 버스 지붕의 작은 빅벤 시계탑만 지우고, 뒤의 비 오는 하늘과 의사당 건물을 자연스럽게 이어 주세요. 대포는 남깁니다. 나머지는 그대로, 1024x500, 글자와 로고 없이.

```
Keep this 1024x500 image exactly, but remove the small clock tower standing on the roof of the
red double-decker bus on the right. Keep the cannon on the roof. Fill the space with the rainy
sky and the Parliament building behind, matching the surroundings. No text, no logos.
```
