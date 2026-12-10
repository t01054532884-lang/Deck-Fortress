# GPT 이미지 요청서 — 전장 환경 모듈 (묶음 F, 16장)

> **보류(2026-12-11 총관리자)**: 3D 전환으로 보류. 3D 에셋이 승인될 때까지 제작자에게 넘기지 않는다. 3D에서 쓸 부분(소품 기준 그림 문구)은 `3D-에셋-요청서.md`에서 재사용한다.

작성: 기획팀, 2026-12-09. 근거: 전장 개선 요청서 v1.0 2·4·5장(VIS-04·VIS-06), `docs/plan/전장개선/README.md`, 참고 A(`docs/plan/전장개선/참고A-목표분위기.png`) 톤, 기존 `GPT이미지-요청서.md` 0장(공통 스타일)·2장(크기 규격)·8장(저장 위치).
전달: 관리자팀 → 제작자. **개발팀·기획팀은 그림을 만들지 않는다. Higgsfield 사용 없음.**

**이 묶음이 필요한 이유**
- 지금 바닥은 타일 2종(`tile_ground_a/b`)을 칸 해시로 섞어서 반복 무늬가 보이고, 보드 밖은 비어 있다(참고 B).
- 참고 A처럼 "숲속 섬·유적 위의 작은 요새"로 읽히려면 보드 밖 절벽·숲·부서진 기둥(VIS-06)과 바닥 변주(VIS-05)가 필요하다. 요청서가 제안한 초기 상한(잔디 변주 4 · 바닥 데칼 6 · 절벽/숲/기둥 6)만 받는다.

**AI 티 줄이기 (2026-12-10 추가, 묶음 G와 공통 — `GPT이미지-요청서-UI재질.md` 1장)**
- 한 묶음 = 같은 시점·광원·**외곽선 굵기**(기준 그림 첨부). 반짝이·빛 입자·의미 없는 장식·글자 같은 낙서(룬·가짜 문자) 금지. 아래 F-0 블록에 영어로 들어 있다.
- 받은 뒤 승인 시트로 거른다. "그럴듯해 보임"만으로 통과시키지 않는다.

**규칙(참고 A에서 가져오지 않는 것)**
- 참고 A의 **S자 흙길·중앙 기지·성벽 배치는 그리지 않는다.** 길은 게임이 실제 경로로 따로 그린다. 바닥 그림에 길 모양이 들어가면 실제 경로로 오해된다.
- 바닥 데칼은 "통행 가능한 바닥 위의 작은 무늬"만. 바위·벽처럼 막힌 칸으로 보이면 안 된다.
- 절벽·숲·기둥은 **보드 밖**에만 놓는다. 보드 안 바위(장애물)는 기존 그림 규칙을 따르고 이 묶음에서 만들지 않는다.

---

## 1. 쓰는 법 (제작자)
1. 새 GPT 대화창 하나. 기존 요청서 **"0. 공통 스타일" 블록**을 먼저 붙여 넣는다.
2. 이어서 아래 **"F-0 환경 추가 규칙"** 블록을 붙여 넣는다. 가능하면 기존 `tower_arrow.png`(스타일 기준)와 `tile_ground_a.png`를 **첨부**하고 "이 두 장과 같은 스타일·조명·시점"이라고 덧붙인다.
3. 항목 블록을 **한 번에 하나씩** 붙여 넣어 1장씩 받는다. **F-01(잔디 기준)이 이 묶음의 기준**이다 — 마음에 들 때까지 F-01만 다시 받고, 확정되면 나머지를 받는다.
4. 받은 원본은 아래 파일명 그대로 `art-src/gpt/F/`(OneDrive, git에 넣지 않음)에 저장해 관리자팀에 넘긴다. 잘라내기·축소·피벗은 2팀.
5. 한 번에 다 받지 않아도 된다. 순서: **F-01~F-04 잔디 → F-11~F-16 외곽 → F-05~F-10 데칼**(외곽이 화면 인상을 가장 크게 바꿈).

## 2. 크기 규격 (기존 manifest 그대로)

| 구분 | 항목 | GPT 생성 | 게임 사용(2팀 가공) | 배경 | 피벗 |
|---|---|---|---|---|---|
| 잔디 변주 | F-01~F-04 | 1024×1024 | **192×192** (manifest `tile`) | 불투명, 4변 이음매 없음 | 칸 전체 |
| 바닥 데칼 | F-05~F-10 | 1024×1024 | **256×256** (manifest `sprite`), 화면에서 0.4~0.8칸 | 투명 | 가운데(바닥에 납작) |
| 외곽 모듈 | F-11~F-16 | 1024×1024 | **256×256**, 화면에서 1~2칸 | 투명 | 바닥 중심(받침 아래 끝, 이미지 아래에서 약 12% 위) |

- 외곽 모듈은 2팀이 1~2칸 크기로 확대해 보드 둘레에 반복·뒤집기로 배치한다. 그래서 **한 장에 한 덩어리**, 좌우 대칭이 아니어도 된다.
- 저장·기록: 기존 요청서 8장 그대로. 가공본 `public/art/tiles/`(F-01~04) · `public/art/decals/`(F-05~10) · `public/art/env/`(F-11~16), `public/art/CREDITS.json`에 `"prompt": "F-xx"`.

---

## 3. F-0 환경 추가 규칙 (공통 스타일 다음에 붙여 넣기)

```
Additional rules for this chat (environment pieces for the same game):
MOOD: A small fortress built on an old ruined island in a calm forest. Calm teal-green grass, grey weathered stone, dark green pine trees, a little moss. Low contrast and low saturation so towers (bronze/copper), the golden core and purple enemies stay the brightest things on screen.
CAMERA AND LIGHT: Exactly the same as before: orthographic, about 60 degrees top-down three-quarter view, soft light from the top-left, soft contact shadows to the lower right.
FLOOR PIECES must look flat and walkable. Never draw a path, road, trail or dirt line on floor pieces. No objects that look like they block a tile.
EDGE PIECES (cliffs, trees, pillars) are scenery outside the play area. Chunky simple shapes that read at small size, few fine details, no glowing parts.
CONSISTENCY: Same outline weight as the attached reference images (tower_arrow.png, tile_ground_a.png) for every piece. If the reference has no heavy outlines, do not add heavy outlines. Never mix outline thicknesses in one image.
NO AI CLUTTER: No sparkles, star glints, lens flares, floating light particles, fireflies or glitter. No meaningless ornaments (ribbons, swirls, tiny gems, gold trim). No letters, numbers, runes, fake writing or scratches that look like writing — carved patterns may only be simple circles and lines.
NEVER: No text, no UI, no grid lines, no characters, no buildings with doors or windows, no bright flowers everywhere, no strong outlines around everything. Do not copy any existing game.
Reply "OK" and wait for my first item.
```

---

## 4. 잔디 변주 4장 (F-01~F-04) — 불투명, 이음매 없음

목표: 기존 `tile_ground_a/b`와 **같은 색·밝기**에서 무늬만 다르게 → 2팀이 좌표 seed로 섞어 반복 무늬를 없앤다. 넷 다 서로, 그리고 기존 a/b와 어떤 순서로 이어도 이음매가 안 보여야 한다.

**F-01 잔디 기준**
```
Item F-01, file tile_grass_1.png. NOT transparent. This is the reference for all floor pieces in this chat.
A seamless, tileable square ground texture seen from the same top-down three-quarter angle: short soft teal-green grass, evenly lit, very low contrast, almost no details. It must match the color and brightness of the attached ground tile. No stones, no flowers, no shadows of objects, no grid lines, no path. All four edges must tile seamlessly.
```

**F-02 잔디 + 작은 돌**
```
Item F-02, file tile_grass_2.png. NOT transparent. Same as F-01 and must tile seamlessly with it, but with two or three tiny flat pale stones pressed into the grass. Same brightness overall. No path.
```

**F-03 잔디 + 결 차이**
```
Item F-03, file tile_grass_3.png. NOT transparent. Same as F-01 and must tile seamlessly with it, but the grass has a slightly different direction and one very soft, slightly darker patch. Same average brightness. No path.
```

**F-04 잔디 + 이끼**
```
Item F-04, file tile_grass_4.png. NOT transparent. Same as F-01 and must tile seamlessly with it, with a little darker moss in one corner area. Same average brightness. No path.
```

## 5. 바닥 데칼 6장 (F-05~F-10) — 투명, 드물게

목표: 잔디 위에 **드물게**(10~15칸 중 1개 정도) 얹는 작은 납작 무늬. 2팀이 좌표 seed로 고정 배치하고 전투 중 다시 뽑지 않는다. 길·덫·사거리 표시보다 눈에 띄면 안 된다.

**F-05 들꽃 몇 송이**
```
Item F-05, file decal_flowers.png. Transparent background. Use F-01 as the style reference.
A small flat cluster of 4-6 tiny pale white and soft yellow wildflowers lying on the ground, seen from the same top-down angle. Flat on the floor, no stems sticking up high. Occupies about half of a tile. No grass background — flowers only, soft and low contrast.
```

**F-06 낙엽·솔잎**
```
Item F-06, file decal_leaves.png. Transparent background. Same style.
A few scattered dry pine needles and two or three small brown leaves lying flat on the ground. About half a tile wide. Very low contrast.
```

**F-07 깨진 판석**
```
Item F-07, file decal_flagstone.png. Transparent background. Same style.
Two or three old flat broken paving stones sunk into the ground, edges partly covered by grass, completely flat (walkable, NOT a wall or block). About 0.7 tile wide. Grey weathered stone, low contrast.
```

**F-08 작은 자갈**
```
Item F-08, file decal_pebbles.png. Transparent background. Same style.
A small loose scatter of tiny grey pebbles lying flat on the ground. About 0.4 tile wide. No big rocks.
```

**F-09 이끼 낀 맨흙**
```
Item F-09, file decal_moss_dirt.png. Transparent background. Same style.
A soft irregular patch of bare earth with a little moss, flat on the ground, soft faded edges that blend into grass. About 0.8 tile wide. Must NOT look like a path or trail — round blob shape, not a line.
```

**F-10 유적 문양 돌**
```
Item F-10, file decal_rune_stone.png. Transparent background. Same style.
One flat old round stone slab sunk into the ground with a faint worn simple carved circle pattern (no letters, no symbols that look like text), partly covered by grass. Completely flat. About 0.6 tile wide. No glow.
```

## 6. 외곽 모듈 6장 (F-11~F-16) — 투명, 보드 밖 전용

목표: 참고 A처럼 플레이 칸 둘레를 숲·절벽·유적으로 감싼다. 2팀이 반복·뒤집기·크기 조정으로 배치하며, **외곽 그림자가 플레이 칸을 가리지 않게** 놓는다(요청서 4장).

**F-11 절벽 가장자리 (앞쪽, 직선)**
```
Item F-11, file env_cliff_front.png. Transparent background. Use F-01 for the grass color.
A straight piece of the island's front edge: a strip of grass on top (same as F-01) with a rocky grey cliff face going down below it, about 2 tiles wide and 1 tile tall in total. Chunky simple rock shapes, a little moss. The top grass edge is perfectly straight and horizontal so pieces can be placed side by side. Base (bottom of the cliff) about 12% above the image bottom.
```

**F-12 절벽 모서리**
```
Item F-12, file env_cliff_corner.png. Transparent background. Same style as F-11.
The front-left corner of the same island edge: the grass top turns a 90-degree corner and the rocky cliff face wraps around it. About 1.5 tiles wide. Must connect visually with F-11.
```

**F-13 소나무 무리 (큰)**
```
Item F-13, file env_pines_large.png. Transparent background. Same style.
A dense group of three dark green pine trees of different heights standing together, simple chunky cone shapes, soft contact shadow under them. About 1.5 tiles wide, about 2 tiles tall. Calm dark green, not bright.
```

**F-14 덤불·작은 나무**
```
Item F-14, file env_bush.png. Transparent background. Same style.
One round leafy bush with a small young tree behind it, simple shapes, dark and medium green. About 1 tile wide, 1 tile tall. Soft contact shadow.
```

**F-15 부서진 돌기둥**
```
Item F-15, file env_pillar_broken.png. Transparent background. Same style as the stone of the towers' bases.
One old broken square stone pillar, top broken off unevenly, a little moss and ivy, standing on a small cracked stone base. About 0.6 tile wide, 1.3 tiles tall. Grey weathered stone, no gold, no glow, no carvings that look like text.
```

**F-16 무너진 유적 벽 조각**
```
Item F-16, file env_ruin_wall.png. Transparent background. Same style.
A short fragment of an ancient ruined stone wall: three or four large stone blocks, some fallen on the ground, moss on top. About 1.5 tiles wide, 0.8 tile tall. It is scenery far from the play area — clearly ruined and broken, must NOT look like the player's buildable wall blocks (no bronze caps, more irregular and mossy).
```

---

## 7. 받은 뒤 확인 (관리자팀·2팀)
`docs/plan/전장개선/에셋-승인-시트.md` 2·3·5장(시점·광원·재질, 피벗·접지·그림자, 투명 경계)에 더해:
- [ ] F-01~F-04를 기존 a/b와 섞어 12×8로 깔았을 때 이음매·반복 무늬·밝기 얼룩이 없음
- [ ] 바닥 그림 어디에도 길·흙줄이 없음(실제 경로로 오해 없음)
- [ ] 데칼이 막힌 칸(바위·벽)처럼 보이지 않음, 길·덫·사거리 표시보다 눈에 덜 띔
- [ ] F-16 유적 벽이 플레이어 방벽(`wall_block_a/b`)과 헷갈리지 않음
- [ ] 외곽 모듈 그림자가 플레이 칸(가장자리 줄 포함)을 가리지 않음
- [ ] 화면에서 가장 밝은 것이 여전히 기지(금빛)·공격 효과(주황)·적(보라)임
- [ ] 16장의 외곽선 굵기가 같고 기존 탑·타일과도 같음, 반짝이·빛 입자·의미 없는 장식·글자 같은 무늬 없음(F-10 유적 돌은 원·선만)

## 8. 이 묶음에서 하지 않는 것
- 보드 안 바위(장애물) 새 그림, 길 타일 16종(비트마스크) — 길은 먼저 코드(저대비 흙길/점선, VIS-05)로 하고, 부족하면 대표 장면 승인 뒤 따로 요청.
- 물·폭포·다리(참고 A의 강) — 애니메이션·반사 비용이 커서 초기 상한에서 뺐다. 대표 장면 승인 뒤 필요하면 추가.
- 카드 일러스트·새 적·새 탑.
