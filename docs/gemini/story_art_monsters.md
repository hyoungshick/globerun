# GlobeRun 그림 2차 요청 (몬스터 일치, 랜드마크 중복 제거, 대표 이미지 재구성)

1차 작업(여우와 빨간 스포츠카)은 잘 반영되었습니다. 이번에는 몬스터와 랜드마크를 바로잡습니다.

## 작업 방법

1. 이 저장소의 브랜치 `art/monster-match`에서 작업해 주세요.
2. 같은 경로에 같은 이름으로 덮어쓰고 커밋, 푸시해 주세요.
   - 스토리 그림: `assets/story/<이름>.webp`, 1600x900
   - 대표 이미지 배경: `docs/store/feature_graphic_bg.png`, 1024x500, 글자 없이
3. 끝나면 알려 주세요.

## 참고 시트 (모두 새로 렌더링한 게임 속 모델)

- 몬스터: `docs/story-refs/sheets/01_seoul-gwanghwamun.png` ~ `15_sydney-harbour.png` (네 방향)
- 레이서와 차: `17_player-car.png`, `17b_player-closeup.png`
- 이전 시트는 옛 모델이라 쓰지 마세요.

## 모든 프롬프트 앞에 붙일 공통 지시

```
Redraw this image in the SAME art style as the attached current image (bright, glossy 3D cartoon,
soft lighting). Every monster must match its attached in-game reference sheet EXACTLY: the same
silhouette, parts, colours and materials. Do not invent new monster designs, do not give them
cartoon faces they do not have, and do not put any driver, rider or extra creature on them.
Each real landmark (Eiffel Tower, Big Ben, Gwanghwamun) appears exactly ONCE as a building. A
monster's own rooftop miniature (the Paris dome's small spire, the London bus's small clock tower)
stays small and is part of the monster, so do not add a second full-size copy next to it.
The racer is the pale sky-blue fennec fox in the modern red sports roadster (sheets 17, 17b).
No text, no logos, no UI.
```

## 1. 스토어 대표 이미지 (가장 중요)

지금은 여우와 차만 크고 몬스터는 배경처럼 작아서, 몬스터를 쫓는 게임이라는 것이 잘 보이지 않습니다.
에펠탑과 빅벤도 두 개씩 그려져 있습니다.

```
1024x500 store banner, no text. Three city slices with diagonal light seams: Seoul at night
(Gwanghwamun gate, neon, rain), Paris at golden hour (one Eiffel Tower), London in rain (one Big Ben).
In each slice its monster is LARGE and in the foreground, smashing the street and fleeing to the
right: the Seoul white-tiger pavilion wagon (sheet 01), the Paris brass lattice dome on four legs
with yellow porthole eyes (sheet 05), the London red double-decker with teeth, roof cannon and small
clock tower (sheet 06). Each monster is clearly bigger than the red car (3 to 4 times its length)
and as eye-catching as the hero. The pale sky-blue fennec fox in the red sports roadster (sheets 17,
17b) chases them from the lower centre, about 30 percent of the frame height, with speed lines and
sparks. Keep the top-centre band (about 110 px) fairly calm for the logo. Debris, sparks, rain
splashes. Bright and saturated.
```

## 2. 스토리 그림

| 파일 | 지금 문제 | 바꿀 것 | 붙일 시트 |
|---|---|---|---|
| op3 | 에펠탑 두 개, 빅벤 두 개, 파리 몬스터가 남색 공 로봇 | 세 칸 구성 유지. 서울 몬스터(01)는 광화문 앞, 파리 몬스터(05, 황동 돔)는 에펠탑 하나 아래, 런던 몬스터(06)는 빅벤 하나 옆에서 거리를 부숨 | 01, 05, 06 |
| gp1 | 파리 몬스터가 걷는 남색 로봇, 런던 버스에 시계탑 포탑 없음, 택시에 해골 범퍼 없음 | 몬스터들이 경기장 광장에 나란히 서서 정면을 봄: 서울(01), 부산(02), 도쿄(03), 파리(05), 런던(06), 뉴욕(07) | 01, 02, 03, 05, 06, 07 |
| gp2 | 호랑이 마차와 상어 차 위에 작은 동물이 타고 있음 | 동물 운전자를 빼고 시트와 같은 모습으로. 여우와 빨간 차는 지금 그대로 | 01, 02, 03, 07, 17, 17b |
| gp3 | 몬스터 위에 작은 운전자 | 운전자를 빼고 시트와 같은 모습으로. 여우와 빨간 차는 지금 그대로 | 01, 02, 03, 07, 17, 17b |
| ed2 | 파리 몬스터가 남색 공 로봇, 런던 버스에 시계탑 없음 | 세 칸 구성 유지, 평화로운 분위기. 각 몬스터(01, 05, 06)는 작아지고 순해진 모습으로 랜드마크 앞에 서 있고 사람들이 반김. 모양은 시트 그대로 | 01, 05, 06 |

## 3차 요청 (대표 이미지 런던 구역만)

2차 결과는 대부분 좋습니다. 대표 이미지 런던 구역에만 빅벤 모양 시계탑이 두 개 남아 있습니다
(버스 뒤 가운데 하나, 오른쪽 하나). `docs/store/feature_graphic_bg.png`만 고쳐 주세요.

```
Edit only the London slice of this 1024x500 banner and keep everything else pixel-identical.
Remove the left/middle clock tower standing behind the bus so that only ONE full-size Big Ben
remains (the tall one on the right). Put the bus's own small clock tower on its roof next to the
cannon, as in sheet 06, so the bus matches the in-game model. No text.
```
