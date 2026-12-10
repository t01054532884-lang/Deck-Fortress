# GPT 이미지 요청서 — 3D 기준 그림 (묶음 H, 1차 17개 분량)

작성: 기획팀, 2026-12-11. 근거: 결정 3D-0·3D-1, `docs/plan/3D-에셋-요청서.md`(1차 17개), `docs/plan/전장개선/3D-전환-기획.md` 1.3(높이)·3.1(도구 역할)·3.2(프롬프트 규칙), 묶음 F·G의 AI 티 규칙.
제작자 방침(2026-12-11, 총관리자 전달): **"GPT 이미지로 만들 수 있는 건 최대한 만들고, 그걸로 Tripo·Higgsfield를 쓴다."**
전달: 총관리자 → 제작자. 제작자가 GPT로 만든다(크레딧·돈 없음). 3D 변환(Tripo 등)은 이 그림을 받은 뒤 별도 승인으로 한다.

## 0. 이 묶음이 하는 일

이 그림은 **게임에 그대로 들어가지 않는다.** 이미지→3D 도구에 넣을 **기준 그림**이다. 그래서 2D 게임 그림과 다른 점이 있다.

| | 2D 게임 그림(묶음 A~G) | 3D 기준 그림(묶음 H) |
|---|---|---|
| 그림자 | 바닥 접지 그림자 있음 | **그림자 없음** — 3D 도구가 그림자를 물체 일부로 착각한다 |
| 빛 | 왼쪽 위 빛, 명암 뚜렷 | 왼쪽 위 빛이지만 **명암 약하게** — 강한 명암은 텍스처에 구워진다 |
| 배경 | 투명 | **투명**(안 되면 순수한 흰 단색) |
| 시점 | 위에서 약 60° | **게임 3D 카메라와 같은 3/4 시점**(수평에서 약 55° 내려다봄, 정면에서 살짝 왼쪽) |
| 잘림 | 칸 안에 맞춤 | **물체 전체가 여백을 두고 다 보여야 함**(잘린 부분은 3D에서 사라짐) |

### 1차 17개 중 무엇을 새로 받나

| 3D ID | 대상 | 기준 그림 | 이 묶음 |
|---|---|---|---|
| 3D-01~04 | 탑 4종 | 기존 `towers/*.png`를 **먼저 그대로 시험**한다(접지 그림자 있음) | 시험이 실패하면 **H-12~H-15**(다시 그리기)로 받는다 |
| 3D-05·06 | 방벽 조각 2 | 없음 | **H-01·H-02** (새로) |
| 3D-07 | 기지 | 기존 `base/core_beacon.png` 먼저 시험 | 실패 시 **H-16** |
| 3D-08 | 적 입구 | 기존 `base/spawn_gate.png` 먼저 시험 | 실패 시 **H-17** |
| 3D-09~11 | 적 3종 | 기존 그림은 작고 옆모습이라 약함 | **H-03~H-05** (새로, 3/4 + 옆모습 2장씩) |
| 3D-12~17 | 소품 6 | 없음 | **H-06~H-11** (새로) |

- **지금 바로 받을 것: H-01~H-11 (11개, 적은 2장씩이라 14장).**
- H-12~H-17은 문구만 준비해 두고, 기존 그림으로 한 3D 시험이 "그림자·빛 구워짐"으로 떨어질 때만 받는다.
- (선택) **H-18~H-21 탑 머리만 4장**: 3D-전환-기획 2.3 "탑은 몸통 + 머리/무기 2조각". 2팀이 첫 시험에서 머리 분리가 필요하다고 할 때만 받는다.
- 묶음 G의 기지 손상 2장(G-06·07)은 3D 기지가 대신하므로 보류(총관리자 2026-12-11). 3D 기지 손상은 "같은 모델에 텍스처만 교체"(3D-전환-기획 2.2)라 GPT 그림이 필요 없다.

## 1. AI 티를 줄이는 규칙 (묶음 F·G와 같고, 3D용 두 줄을 더함)

1. 한 묶음 = 같은 시점·같은 광원·같은 외곽선 굵기. 첫 장(H-01)이 기준이고, 이후 매번 기준 그림을 첨부한다.
2. 반짝이·빛 입자·렌즈 플레어 금지.
3. 의미 없는 장식(리본·소용돌이·작은 보석·잔 볼트·금테) 금지.
4. 글자·숫자·룬·가짜 문자·글자 같은 긁힘 금지. 문양은 원·선만.
5. 재질 결의 크기를 비슷하게. 사진 같은 질감 금지.
6. **(3D용) 큰 덩어리 3~5개로 읽히는 형태.** 얇은 가시·실 같은 끈·떠 있는 조각은 3D에서 녹아내리거나 끊어지므로 금지.
7. **(3D용) 물체 하나만, 받침이나 바닥 판 없이**(기지·입구는 자기 받침 포함). 그림자·바닥 반사 없음.

## 2. 쓰는 법 (제작자)

1. 새 GPT 대화창 하나를 연다. 기존 요청서 **"0. 공통 스타일"**은 붙이지 않는다(그림자·카메라 문장이 다름). 아래 **"H-0"** 블록만 붙인다.
2. 첨부: `public/art/towers/tower_arrow.png`(화풍 기준 — 색·칠하는 방식만 따르고 그림자는 따르지 않음).
3. 한 번에 한 항목씩. **H-01(방벽 일자)이 이 묶음의 기준**이다. 마음에 들 때까지 H-01만 다시 받고, 확정되면 나머지에 H-01을 첨부해 "같은 시점·빛·칠하는 방식"으로 받는다.
4. 적(H-03~05)은 항목마다 **2장**(3/4 시점 1장 + 옆모습 1장)을 받는다. 2장은 같은 대화에서 이어서 받는다(같은 생물이어야 함).
5. 저장: `art-src/gpt/H/<파일명>`(OneDrive, git 밖) → 총관리자에게 넘긴다. 게임 폴더(`public/`)에는 넣지 않는다(3D 변환 입력용).

## 3. 크기·규격

| 항목 | GPT 크기 | 배경 | 화면 안 위치 |
|---|---|---|---|
| 전부 | 1024×1024 정사각 | 투명(안 되면 순수 흰색 #FFFFFF 단색) | 물체가 가운데, **사방 여백 10% 이상**, 물체가 화면 높이의 60~75% |

- 높이(1칸 = 1.0, `3D-전환-기획.md` 1.3): 방벽 0.6 · 탑 1.0~1.3 · 기지 1.6 · 일반 적 0.4~0.6 · 바위 0.5~0.8. 문구에 "폭 대비 높이"로 넣었다. 그림의 비율이 3D 모델의 비율이 된다.
- 정면: 판의 아래쪽(카메라 쪽)을 보는 면이 정면이다. 탑·입구·적은 **정면이 카메라 쪽**을 향하게 그린다.

---

## 4. H-0 (대화창 맨 처음에 붙여 넣기)

```
You are making original concept images for a small indie strategy tower-defense game. These images will be converted into 3D models by an image-to-3D tool, so they must be clean reference images. Every image in this chat follows these rules:

STYLE: Original stylized fantasy, hand-painted look, thick simple shapes, slightly rounded toy-like edges. Each object is built from 3 to 5 big readable masses. Minimal fine detail. Match the colors and painting style of the attached reference image, but NOT its shadow.
PALETTE: Warm brown, stone grey, bronze and muted green, medium-low saturation. Only one accent color per object when I ask for it. Enemies are muted purple-black with small amber eyes.
CAMERA: The same for every image: three-quarter view from above — looking down at about 55 degrees, from the front and slightly to the left — so the top, the front and a little of the left side are visible. Nearly orthographic, very little perspective.
LIGHT: Soft, even light from the top-left. Weak shading only. NO cast shadow, NO ground shadow, NO reflections, NO ambient-occlusion blob under the object.
FRAMING: Exactly one object, centered, fully visible with at least 10% empty margin on every side. No ground plane, no floor tile, no pedestal (unless I ask for one). Transparent background; if transparency is impossible, a pure flat white background.
3D-FRIENDLY: No thin spikes, no loose strings or chains, no floating pieces, no see-through holes, no glowing particles around the object.
NO AI CLUTTER: No sparkles, star glints, lens flares or glitter. No meaningless ornaments (ribbons, swirls, tiny gems, rows of bolts, gold trim). No letters, numbers, runes, fake writing, signatures or scratches that look like writing — carved patterns may only be simple circles and lines.
NEVER copy or imitate any existing game's art, buildings or characters. No humans.

Reply "OK" and wait for my first item.
```

## 5. 지금 받을 것 — H-01~H-11

### 방벽 조각 (3D-05·06)

**H-01 방벽 일자 조각 (묶음 기준)**
```
Item H-01, file ref_wall_block.png. This is the style reference for the rest of this chat.
One block of a low defensive wall: rough grey stone bricks in 2 or 3 big courses with a flat walkable top and a little moss on top edges. Square footprint. Height about 0.6 of its width. All four sides are plain straight stone so identical blocks can be placed next to each other in any direction. No towers, no doors, no banners.
```

**H-02 방벽 모서리 조각**
```
Item H-02, file ref_wall_corner.png. Same stone, same size, same camera and light as H-01 (attached).
A corner block of the same low wall: the same square stone block, but with one slightly taller corner post (height about 0.75 of its width) with a simple rounded stone cap. All four sides still plain stone. No ornaments.
```

### 적 3종 (3D-09~11) — 항목마다 2장

적은 사람 모양이 아니다. 실루엣이 종류마다 달라야 한다(3D-전환-기획 3.2): **그림자 = 둥근 덩어리, 질주체 = 낮고 길쭉, 중갑체 = 넓적한 네모**.

**H-03 그림자 (E01)**
```
Item H-03a, file ref_enemy_shadow_a.png. Same camera and light as H-01.
A small friendly-looking shadow creature: one round soft body like a solid blob of dark violet smoke, slightly wider at the bottom, two small glowing amber eyes on the front, two tiny stubby feet. Height about 0.9 of its width. Facing the camera. Solid shape, not transparent, no wisps flying off.
```
```
Item H-03b, file ref_enemy_shadow_b.png. The exact same creature as H-03a (attached), same colors and size, seen straight from its left side at eye level, no shadow.
```

**H-04 질주체 (E02)**
```
Item H-04a, file ref_enemy_runner_a.png. Same camera and light as H-01, same creature family as H-03a (attached).
A fast creature: low and long, like a sleek dark violet lizard-fox shape with a pointed head, a short thick tail and four short legs tucked under the body, amber eyes. Length about 1.8 times its height. Facing toward the camera's left in a three-quarter view.
```
```
Item H-04b, file ref_enemy_runner_b.png. The exact same creature as H-04a (attached), seen straight from its left side at eye level, no shadow.
```

**H-05 중갑체 (E03)**
```
Item H-05a, file ref_enemy_armored_a.png. Same camera and light as H-01, same creature family as H-03a (attached).
A slow heavy creature: a wide, squat, boxy body covered by two or three big plain dark-iron armor plates on its back and front, short thick legs, small amber eyes under the front plate. Width about 1.3 times its height. Facing the camera. Plates are smooth, no spikes, no rivets.
```
```
Item H-05b, file ref_enemy_armored_b.png. The exact same creature as H-05a (attached), seen straight from its left side at eye level, no shadow.
```

### 소품 6 (3D-12~17) — 판 위 바위 칸과 판 밖 숲·유적

**H-06 큰 바위**
```
Item H-06, file ref_rock_a.png. Same stone color and painting style as H-01 (attached).
One large rounded boulder made of 2 or 3 overlapping smooth rock masses, grey with a little moss on top. Fits on one square tile; height about 0.7 of its width. Low and round — it must not look like a tower.
```

**H-07 작은 돌무더기**
```
Item H-07, file ref_rock_b.png. Same stone as H-06 (attached).
A small pile of 3 to 5 rounded stones touching each other as one connected group, height about 0.4 of its width.
```

**H-08 낮은 소나무**
```
Item H-08, file ref_pine.png. Same style as H-01.
A short stylized pine tree: three stacked rounded cone layers of dark muted green foliage on a thick short brown trunk. Height about 1.6 times its width. Foliage is solid smooth masses, not individual needles.
```

**H-09 덤불**
```
Item H-09, file ref_bush.png. Same style and green as H-08 (attached).
A round low bush made of 3 or 4 soft overlapping leafy balls, muted green, height about 0.6 of its width. No flowers, no berries.
```

**H-10 낡은 울타리 한 칸**
```
Item H-10, file ref_fence.png. Same style as H-01, same wood brown as the H-08 trunk.
One straight section of an old wooden fence: two thick posts and two thick horizontal planks between them, slightly weathered. The section is about 1 unit long, 0.5 high and thin. Planks are thick (not thin sticks). No nails, no rope.
```

**H-11 부러진 유적 기둥**
```
Item H-11, file ref_ruin_pillar.png. Same stone as H-01 (attached).
An old broken stone pillar of a forgotten ruin: a thick round column with a square base, snapped off at about 1.2 units high with a rough broken top, a little moss and one simple carved ring line. No letters, no runes, no faces.
```

## 6. 시험 실패 시 받을 것 — H-12~H-17 (문구만 준비)

기존 2D 그림으로 3D 시험을 했는데 **그림자가 모델에 붙거나 빛이 구워져서** 떨어지면 받는다. 기존 그림을 첨부하고 "같은 물체를 그림자 없이, 새 카메라로 다시"만 요청한다.

```
Item H-12, file ref_tower_arrow.png. Redraw EXACTLY the object in the attached image (same design, colors, materials and proportions), but following this chat's CAMERA, LIGHT and FRAMING rules: no ground shadow, weak shading, nothing cut off. Height about 1.3 times its base width. Keep the crossbow on top facing the camera.
```
- H-13 `ref_tower_fire.png`: 위 문장 + `Height about 1.25 times its base width.` (첨부 `tower_fire.png`)
- H-14 `ref_tower_mortar.png`: 위 문장 + `Height about 1.1 times its base width. The mortar barrel opening faces up and toward the camera.` (첨부 `tower_mortar.png`)
- H-15 `ref_tower_frost.png`: 위 문장 + `Height about 1.3 times its base width.` (첨부 `tower_frost.png`, 3D 높이 상한 1.3 때문에 2D의 1.45보다 낮춤)
- H-16 `ref_core.png`: 위 문장 + `Height about 1.6 times its base width. Keep its own round stone platform.` (첨부 `core_beacon.png`, 3D에서 기지는 판에서 가장 높은 표지)
- H-17 `ref_gate.png`: 위 문장 + `Height about 1.2 times its width. Keep its own ground part. The opening faces the camera.` (첨부 `spawn_gate.png`)

## 7. (선택) 탑 머리만 — H-18~H-21

2팀이 "몸통 + 머리" 2조각이 필요하다고 할 때만. 각 탑의 3D 기준 그림(기존 그림 또는 H-12~15)을 첨부한다.
```
Item H-18, file ref_tower_arrow_head.png. Only the top weapon part (the crossbow and its turning mount) of the attached tower, alone, same camera, same light, same size as in the full tower, nothing else.
```
- H-19 화염(불 뿜는 노즐 머리), H-20 박격(포신과 받침), H-21 서리(수정 머리) — 같은 문장, 파일명 `ref_tower_<이름>_head.png`.

## 8. 받은 뒤 확인 (총관리자·2팀, 3D 변환 전에)

- [ ] 그림자·바닥 반사·바닥 판이 없다(기지·입구의 자기 받침만 허용)
- [ ] 물체 전체가 여백 안에 다 보이고 잘린 곳이 없다
- [ ] 같은 카메라(약 55° 내려다봄, 정면에서 살짝 왼쪽)다. H-01과 나란히 놓았을 때 각도가 튀지 않는다
- [ ] 폭 대비 높이가 문구 값 ±10%다
- [ ] 큰 덩어리 3~5개로 읽힌다. 얇은 가시·끈·떠 있는 조각이 없다
- [ ] 적 a·b 두 장이 같은 생물이다(색·비율·눈 위치)
- [ ] 적 3종의 실루엣이 흑백 64px에서 둥근/길쭉/네모로 구별된다
- [ ] 반짝이·의미 없는 장식·글자 같은 무늬가 없다
- [ ] 특정 게임의 건물·유닛과 닮지 않았다

통과한 그림으로 `3D-에셋-요청서.md` 9장 순서(화살탑 시험 먼저)에 따라 3D 변환을 한다.
