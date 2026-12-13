# GlobeRun 스토리 그림 통일 요청 (주인공 여우, 빨간 스포츠카)

주인공과 차를 게임 속 모델 하나로 맞추는 작업입니다. 지금 그림에는 세 가지가 섞여 있습니다.
여우 + 클래식 오픈카(코브라 스타일), 토끼 + 장난감 차, 그리고 게임 속 여우 + 스포츠카입니다.
모두 게임 속 모델(시트 17, 17b)로 통일합니다.

## 작업 방법

1. 이 저장소의 브랜치 `art/fox-unify`에서 작업해 주세요.
2. 그린 파일을 아래 경로에 같은 이름으로 덮어쓰고 커밋, 푸시해 주세요.
   - 스토리 그림: `assets/story/<이름>.webp`, 1600x900, webp (품질 85 정도)
   - 스토어 대표 이미지: `docs/store/feature_graphic_bg.png`, 1024x500, 글자 없이
3. 끝나면 알려 주세요. 로고와 띠 글자는 제가 `tools/store/feature_graphic.py`로 다시 얹습니다.

## 참고 자료

- `docs/story-refs/sheets/17_player-car.png` 차와 레이서 (게임 모델, 네 방향)
- `docs/story-refs/sheets/17b_player-closeup.png` 레이서 얼굴과 몸
- `docs/story-refs/sheets/16_cryo-titan.png` 크라이오 타이탄 (두 다리로 선 새 모델)
- 각 장면의 지금 그림: `assets/story/<이름>.webp`
- 몬스터 시트: `docs/story-refs/sheets/01~15`

## 모든 장면 프롬프트 앞에 붙일 공통 지시

```
Redraw this story panel in the SAME art style as the attached current panel
(bright, glossy 3D cartoon, soft lighting, 16:9, 1600x900). Keep the composition,
background, monsters and every other character as they are, except what is listed below.

The player character is a pale sky-blue FENNEC FOX (sheet 17b), never a bunny:
very large pointed ears with beige insides, cream muzzle and chest, big dark eyes,
small pink cheeks, gold goggles pushed up on the forehead, an orange and white striped scarf.

The player's car is the in-game MODERN RED SPORTS ROADSTER (sheet 17), never a classic
Cobra-style roadster and never a toy car: low wedge body, white twin stripes over the hood
and the tail, round yellow headlights, a white rear wing on struts, black five-spoke wheels,
open cockpit with a white roll bar behind the driver.

The fox is about one third of the car's height when seated. A city monster is about
3 to 4 times the length of the car; the Cryo Titan (sheet 16) is about 5 times and stands
upright on two thick legs. No text, no logos, no UI.
```

## 장면별 요청

| 파일 | 지금 문제 | 바꿀 것 | 붙일 시트 |
|---|---|---|---|
| op4 | 오른쪽 절반이 토끼와 장난감 차 | 왼쪽 Echo와 관제실은 그대로 두고, 오른쪽 절반만 다시: 여우 레이서가 빨간 스포츠카에 앉아 웃으며 고글을 고쳐 쓰는 모습 | 17, 17b |
| rg3 | 토끼와 장난감 차 | 여우 레이서가 빨간 스포츠카로 큰 황금 링을 뛰어넘어 통과, 열대 해안 도로 위. 링은 두껍고 광택 있는 금색 | 17, 17b |
| ed4 | 토끼와 장난감 차 | 여우 레이서가 빨간 스포츠카를 타고 작은 지구 위에서 손을 흔듦, 밤하늘 불꽃놀이 | 17, 17b |
| ed1 | 차가 코브라 스타일, 타이탄이 옛 모습 | 차를 시트 17로, 쓰러진 타이탄은 시트 16 모습(두 다리)으로 무너져 빛을 잃음, 옆에 따뜻한 금색 코어 결정 | 17, 17b, 16 |
| es1 | 차가 코브라 스타일 | 차만 시트 17로. 타이탄은 시트 16처럼 두 다리로 선 모습 유지 | 17, 17b, 16 |
| es3 | 차가 코브라 스타일 | 차만 시트 17로. 바로 뒤에서 쫓는 타이탄은 시트 16 | 17, 17b, 16 |
| fn2 | 차가 코브라 스타일 | 차만 시트 17로. 오로라 아래 타이탄(시트 16)과 마주 봄 | 17, 17b, 16 |
| gp2 | 차가 코브라 스타일 | 출발선 맨 앞의 차만 시트 17로. 다른 몬스터 차들은 그대로 | 17, 17b |
| gp3 | 차가 코브라 스타일 | 맨 앞에서 튀어 나가는 차만 시트 17로. 나머지는 그대로 | 17, 17b |

## 스토어 대표 이미지 (feature_graphic_bg.png)

지금 그림의 서울, 파리, 런던 세 구역 구성은 그대로 두고, 가운데 차만 시트 17의 빨간 스포츠카로 바꿔 주세요.
여우 색은 시트 17b에 맞춰 주세요. 1024x500, 글자와 로고 없이(나중에 얹습니다).
남극, 얼음 동굴, 최종 보스는 넣지 마세요.

추가 프롬프트:

```
Keep this 1024x500 store image exactly (three city slices, monsters, lighting) but replace
the hero's classic roadster with the in-game modern red sports roadster from sheet 17,
drifting toward the right with speed lines and sparks, the pale sky-blue fennec fox from
sheet 17b at the wheel. Remove all text and logos. Do not show Antarctica, ice caves or the
final boss.
```
