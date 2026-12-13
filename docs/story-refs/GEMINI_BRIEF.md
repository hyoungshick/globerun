> 2026-12-14: 이 문서는 폐기되었습니다. 주인공은 토끼가 아니라 여우로 통일합니다. `docs/gemini/story_art_fox.md`를 따르세요.

# GlobeRun 스토리 그림 다시 그리기 요청 (몬스터와 플레이어 캐릭터 맞추기)

## 공통 지시 (모든 장면 프롬프트 앞에 붙여 주세요)

```
Redraw this story panel in the SAME art style as the attached current panel
(bright, glossy 3D cartoon, soft lighting, 16:9, 1600x900).
The monsters must match the attached in-game reference sheets EXACTLY:
same silhouette, same block shapes, same colours, same parts
(wheels, legs, hats, cannons, spikes, fins) and the same googly eyes with angry brows on the front.
They are toy-like vehicle monsters built from chunky blocks. Do NOT turn them into animals, robots or realistic machines.
Keep the blocky proportions, but render them with the panel's polished lighting and materials.
The player character is a light-blue BUNNY, not a fox (sheets 17 and 17b):
long upright ears with round tips and beige insides, white muzzle and chest, big navy eyes,
gold goggles pushed up on the forehead, small pink cheeks, no scarf.
The player's car is the red roadster with a white centre stripe and a dark navy rear wing (sheet 17).
Scale: a city monster is about 3 to 4 times the length of the player's red car; the Cryo Titan is about 5 times.
No text, no logos, no UI.
```

첨부할 것:
- 해당 장면의 현재 그림 (current_panels 폴더)
- 그 장면에 나오는 몬스터의 참고 시트 (sheets 폴더)
- 플레이어가 나오는 장면은 시트 17과 17b를 함께 붙여 주세요

## 장면별 요청

| 장면 | 대사 | 등장 몬스터 (시트 번호) | 장면 프롬프트 |
|---|---|---|---|
| op3 | 빛이 닿은 도시마다 상징물이 괴물로 변해 거리를 부수기 시작했다. | 01 Seoul, 05 Paris, 06 London | Three vertical panels side by side. Left: the Seoul monster (sheet 01) rampaging on a street in front of Gwanghwamun gate. Middle: the Paris monster (sheet 05) under the Eiffel Tower. Right: the London monster (sheet 06) by Big Ben. Debris and fleeing people, daytime. |
| gp1 | 코어에서 풀려난 괴물들은 아직 승부가 끝나지 않았다고 했다. | 01, 02, 04, 05, 06 | The five monsters (sheets 01 Seoul, 02 Busan, 04 Shanghai, 05 Paris, 06 London) lined up side by side in a colourful racing stadium plaza, facing the viewer, eager to race. |
| gp2 | 진짜 레이스를 원해요. 지름길 없이 세 바퀴. | 01, 02, 04 + 17 | Starting grid on a race circuit under red start lights. The player (sheet 17) in the front row with the Seoul monster (01) beside it; Busan (02) and Shanghai (04) monsters in the rows behind. |
| gp3 | 몬스터 그랑프리, 시작! | 01, 02, 05 + 17 | Green lights, cars launching. The player (17) in front, the Seoul (01), Busan (02) and Paris (05) monsters right behind, confetti and cheering crowd. |
| es1 | 작은 레이서여. 그 조각들은 내 것이다. | 16 + 17 | The Cryo Titan (sheet 16) looming over a snowy desert road with ice crystals bursting from the ground; the small player car (17) in front of it. |
| es2 | 크라이오 타이탄 본체예요! 도망쳐요! | 16 | Keep Echo and the control room exactly as in the current panel; only the monitor shows the Cryo Titan (16) in the snow. |
| es3 | 버텨라. 조각을 지켜라. | 16 + 17 | The player car (17) racing away on an icy road; the Cryo Titan (16) chasing close behind with ice shards flying. |
| es4 | 도망쳐라. 세상의 끝에서 기다리겠다. | 16 | The Cryo Titan (16) standing on a snowy road at dusk, the player's car a tiny dot far away. |
| fn2 | 왔구나. 그렇다면 얼어붙어라. | 16 + 17 | Antarctica under the aurora; the Cryo Titan (16) facing the player car (17) across the ice. |
| ed1 | 타이탄이 쓰러지고, 코어의 빛이 다시 따뜻해졌다. | 16 | The Cryo Titan (16) collapsed and dimmed beside a glowing warm-gold core crystal in the ice. |
| ed2 | 상징물들이 하나둘 제자리로 돌아왔다. | 01, 05, 06 | Same three-panel layout as op3, peaceful: each monster (01, 05, 06) now small and calm, parked in front of its landmark with happy people around. |
| op4 | (Echo와 레이서 소개) | 17, 17b | Keep Echo on the left exactly as in the current panel. Redraw only the right half: the bunny racer (17b) smiling in the red car, adjusting the gold goggles. |
| rg3 | (링 보너스 성공) | 17, 17b | The bunny racer in the red car (17) flying through a big golden ring over a tropical coastal road. |
| ed4 | (엔딩) | 17, 17b | The bunny racer in the red car (17) on top of a small globe, waving, with fireworks in a night sky. |

## 플레이어 캐릭터

게임 속 레이서는 고글을 쓴 하늘색 토끼입니다. 지금 그림의 여우처럼 보이는 캐릭터를 모든 장면에서 토끼로 바꿔 주세요. 플레이어가 나오는 장면은 op4, gp2, gp3, es1, es3, fn2, rg3, ed4입니다. rg1은 차 안에서 본 화면이라 캐릭터가 나오지 않으므로 그대로 둡니다.

## 돌려받을 파일

- 같은 이름의 webp 파일 (예: op3.webp), 1600x900
- 받은 파일은 assets/story에 그대로 덮어쓰면 됩니다.
