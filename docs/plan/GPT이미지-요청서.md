# GPT 이미지 요청서 (덱 포트리스 그림 소재)

작성: 기획팀, 2026-12-06. 근거: 결정 K08(도형 먼저 + 그림은 GPT 요청서), 기획서 14장(아트 방향·제작 목록·규격), `docs/gdd/developer/image-prompts.json`과 콘셉트 3장(참고만 하고 그대로 복사하지 않음).

**이 문서를 쓰는 법 (제작자 → GPT 이미지 제작자)**
1. 아래 **묶음** 하나를 GPT 대화창 하나로 진행한다. 대화창마다 먼저 **"0. 공통 스타일"** 블록을 붙여 넣는다.
2. 그다음 그 묶음의 항목 블록을 **한 번에 하나씩** 붙여 넣어 이미지 1장씩 받는다. (여러 개를 한 장에 모아 받으면 잘라내기·크기 맞추기가 어려워진다.)
3. 묶음의 첫 이미지가 **스타일 기준**이다. 마음에 들 때까지 이것만 다시 받고, 확정되면 나머지 항목에는 "앞의 기준 이미지와 같은 스타일·조명·시점으로"가 이미 들어 있으니 그대로 붙여 넣는다.
4. 받은 원본 PNG는 아래 **파일명** 그대로 저장해 관리자팀에 넘긴다(저장 위치는 8장). 크기 조정·잘라내기는 개발 2팀이 한다.
5. 언제: **첫 플레이테스트(G1) 이후** 도형을 갈아 끼울 때 쓴다. 지금은 묶음 A만 미리 받아 두어도 된다(우선순위 1장 표).

---

## 1. 우선순위와 묶음

| 순서 | 묶음 | 단계 | 장수 | 내용 | 언제 |
|---|---|---|---|---|---|
| 1 | **A. 전장 기본** | P0 | 13 | 스타일 기준(화살탑) + 타워 3 + 방벽 2 + 기지 + 입구 + 바닥 타일 2 + 적 3 | G1 직후 (먼저 받아도 됨) |
| 2 | **B. 카드 P0** | P0 | 8 + 아이콘 1세트 | 카드 일러스트 8장(C01~C08), 아이콘 시트 | G1 직후 |
| 3 | ~~C. P1 추가~~ **→ 대체됨** | — | — | `GPT이미지-요청서-카드2.md`(묶음 C1·C2·C3, 새 카드 32종)로 대체 (2026-12-06) | — |
| 4 | **D. 대표 그림** | P1 데모 | 3 | 앱 아이콘, 타이틀 배경(키 아트), 로고 심볼 | P1 데모·스토어 준비 때 |
| 5 | E. 효과 텍스처(선택) | P1 | 4 | 불꽃·서리·폭발·누출 입자 | 코드 효과가 부족할 때만 |

카드 틀·버튼·HP 바·경로 선은 **코드(CSS/캔버스)로 그린다** — GPT 요청 없음. 카드 틀은 6장에 선택 항목으로만 남겼다.

---

## 0. 공통 스타일 (모든 대화창 맨 처음에 붙여 넣기)

```
You are making original 2D game art for a small indie strategy tower-defense game (working title "Deck Fortress"). Every image I ask for in this chat must follow these rules:

STYLE: Original stylized fantasy. Clean hand-painted look with soft low-poly shapes, strong readable silhouettes, minimal fine detail so each object still reads clearly when shrunk to 64 pixels. Materials: weathered stone, bronze and copper.
PALETTE: Calm teal / blue-green environment. Warm golden-amber for the player's core (the thing being defended). Orange-coral for attack effects (fire, sparks, glows). Enemies are muted purple-black with small amber highlights. Keep colors calm, not neon.
CAMERA: Orthographic (no perspective distortion). Three-quarter top-down view: we look down at about 60 degrees from the front, so we see the top and the front face of objects. The same camera angle, same scale and same lighting (soft light from the top-left, soft contact shadow directly under the object) for every image.
GRID: The game board is a square grid. One object stands on one square floor tile. Draw the object's base so it fits inside one square tile seen from this angle.
OUTPUT: One single object per image, centered horizontally, with empty margin around it. Transparent background (PNG with alpha) unless I say otherwise.
NEVER: No text, letters, numbers, logos, watermarks, UI frames or borders. Do not copy or imitate any existing game's art, characters, logos or UI (for example Emberward, Hearthstone, Kingdom Rush, Bloons, Clash, Warcraft). No humans. Friendly, readable monsters — not scary or gory.

Reply "OK" and wait for my first item.
```

---

## 2. 크기·시점 규격 (기획서 14장 "1칸 = 1유닛, 바닥 중심 피벗"의 2D 버전)

| 구분 | GPT 생성 크기 | 게임 사용 크기(2팀 축소) | 배경 | 배치 기준(피벗) |
|---|---|---|---|---|
| 건물·적 스프라이트 | 1024×1024 정사각 | 256×256 (1칸 = 가로 192px 기준) | 투명 | **바닥 중심**: 물체 받침의 가로 중앙, 받침 아래 끝. 생성 시 받침이 이미지 아래에서 약 12% 위에 오도록 요청 |
| 바닥 타일 | 1024×1024 | 192×192 | 불투명, 이음매 없음 | 칸 전체 |
| 카드 일러스트 | 1024×1024 | 카드 그림 창 비율에 맞춰 가운데 자름 | 불투명 | 가운데에 주제 |
| 아이콘 | 1024×1024 시트(3×3) | 각 64×64 | 투명 | 칸마다 가운데 |
| 앱 아이콘 | 1024×1024 | 플랫폼별 축소 | 불투명(모서리 둥글게 하지 않음) | — |
| 타이틀 배경 | 1536×1024 (가로 3:2) | 화면에 맞춰 자름 | 불투명 | 가운데 30%는 비워 둠(로고·버튼 자리) |

- 크기 비율(1칸 = 1.0 기준 높이): 방벽 0.7 · 기지 1.3 · 타워 1.1~1.5 · 지원 1.0 · 그림자(적) 0.55 · 질주체 0.5 · 중갑체 0.85. 각 항목 문구에 넣어 두었다.
- 점유·충돌·사거리는 그림이 아니라 논리 격자로 정한다(그림이 칸을 조금 넘어도 된다).
- 적은 **오른쪽을 보는 그림 1장**만 받는다(적은 대부분 오른쪽으로 이동). 왼쪽은 좌우 뒤집기, 걷기·피격·사망은 코드(통통 튀기·번쩍임·사라짐)로 한다.
- 타워 포탑 회전은 하지 않는다. 발사 방향은 코드 효과로 보여 준다.

---

## 3. 묶음 A — 전장 기본 (13장)

대화창 하나. "0. 공통 스타일" → A-01 → (기준 확정 후) A-02부터.

| # | 파일명 | 용도 | 크기·배경 |
|---|---|---|---|
| A-01 | `tower_arrow.png` | C03 화살탑 (스타일 기준) | 1024 정사각, 투명 |
| A-02 | `tower_fire.png` | C04 화염탑 | 〃 |
| A-03 | `tower_mortar.png` | C05 박격포 | 〃 |
| A-04 | `tower_frost.png` | C06 서리탑 | 〃 |
| A-05 | `wall_block_a.png` | C01 방벽 1칸 / C02 ㄴ자 방벽은 이 블록 3개로 구성 | 〃 |
| A-06 | `wall_block_b.png` | 방벽 변형(반복 느낌 줄이기) | 〃 |
| A-07 | `core_beacon.png` | 기지 | 〃 |
| A-08 | `spawn_gate.png` | 적 입구 | 〃 |
| A-09 | `tile_ground_a.png` | 바닥 타일 | 1024, 불투명, 이음매 없음 |
| A-10 | `tile_ground_b.png` | 바닥 타일 변형 | 〃 |
| A-11 | `enemy_shadow.png` | E01 그림자 | 1024 정사각, 투명 |
| A-12 | `enemy_runner.png` | E02 질주체 | 〃 |
| A-13 | `enemy_armored.png` | E03 중갑체 | 〃 |

**A-01 화살탑 (스타일 기준)**
```
Item A-01, file tower_arrow.png. This is the STYLE REFERENCE for everything after it.
A slim defensive arrow tower on a small square stone base: a short stone column topped by a bronze crossbow-like launcher, with a small teal cloth banner. Height about 1.3 tiles. Single-target, precise feel.
Base sits about 12% above the bottom edge of the image, centered horizontally. Transparent background, soft contact shadow under the base. Follow all the shared rules.
```

**A-02 화염탑**
```
Item A-02, file tower_fire.png. Same style, camera, lighting and scale as the reference image (A-01).
A sturdy copper fire tower on the same kind of square stone base: a rounded copper tank with a wide flared nozzle on top and a warm orange glow inside a small grated window. Height about 1.2 tiles. It should look like it sprays flame in a wide cone, but do NOT draw any flame — the tower only, idle.
Base about 12% above the bottom edge, centered. Transparent background.
```

**A-03 박격포**
```
Item A-03, file tower_mortar.png. Same style, camera, lighting and scale as the reference image.
A chunky, low stone-and-bronze mortar on the same kind of square stone base: a wide short barrel pointing up at an angle, heavy bolted bands, a small stack of round shells beside it on the base. Height about 1.1 tiles, wider and heavier-looking than the other towers.
Base about 12% above the bottom edge, centered. Transparent background.
```

**A-04 서리탑**
```
Item A-04, file tower_frost.png. Same style, camera, lighting and scale as the reference image.
A frost tower on the same kind of square stone base: a slender pale stone obelisk holding a floating icy-blue crystal at the top, with a few small frost patches on the base. Height about 1.5 tiles. Cool blue accent, but keep it in the same calm palette.
Base about 12% above the bottom edge, centered. Transparent background.
```

**A-05 / A-06 방벽 블록**
```
Item A-05, file wall_block_a.png. Same style, camera, lighting and scale as the reference image.
One square defensive wall block that fills exactly one floor tile: stacked weathered stone blocks with a thin bronze cap, about 0.7 tiles tall. Its four sides are plain and straight so that several identical blocks placed next to each other (left/right and front/back) look like one continuous wall. No towers, no banners.
Base about 12% above the bottom edge, centered. Transparent background.
```
```
Item A-06, file wall_block_b.png. Same as A-05 (same size, same outline, same footprint), but a slightly different stone pattern and a little moss on one corner, so repeated walls look less copy-pasted.
```

**A-07 기지**
```
Item A-07, file core_beacon.png. Same style, camera, lighting and scale as the reference image.
The player's core that must be defended: a compact round stone platform on one tile with a glowing warm golden-amber beacon crystal or flame in a bronze cradle at the top. It is the brightest, warmest object on the board. Height about 1.3 tiles. Calm and hopeful, not aggressive.
Base about 12% above the bottom edge, centered. Transparent background.
```

**A-08 입구**
```
Item A-08, file spawn_gate.png. Same style, camera, lighting and scale as the reference image.
The enemy entrance on one tile: a low broken stone arch with a dim purple-black swirling shadow inside it on the ground, facing to the right (enemies walk out toward the right). Height about 1.0 tile. Slightly ominous but friendly-cartoon, not horror.
Base about 12% above the bottom edge, centered. Transparent background.
```

**A-09 / A-10 바닥 타일**
```
Item A-09, file tile_ground_a.png. This one is NOT transparent.
A seamless, tileable square ground texture seen from the same top-down three-quarter angle: soft teal-green grass mixed with a few flat pale stones. Very low contrast and few details so towers and enemies on top stay readable. No objects, no shadows of objects, no grid lines. The left/right and top/bottom edges must tile seamlessly.
```
```
Item A-10, file tile_ground_b.png. Same as A-09 and must tile seamlessly with it, but with slightly more flat stones and a few tiny flowers.
```

**A-11~A-13 적 3종**
```
Item A-11, file enemy_shadow.png. Same style, camera, lighting and scale as the reference image.
The basic enemy "Shadow": a small round charcoal-purple blob creature with two glowing amber eyes and tiny stubby feet, facing RIGHT in a walking pose. About 0.55 tiles tall. Cute but clearly an enemy.
Feet about 12% above the bottom edge, centered. Transparent background, small contact shadow.
```
```
Item A-12, file enemy_runner.png. Same style, camera and scale.
The fast enemy "Runner": a lean, low creature made of dark angular crystal shards with a swept-back silhouette and long legs, leaning forward, facing RIGHT, clearly built for speed. About 0.5 tiles tall, smaller and thinner than the Shadow. Same purple-black with amber highlights.
Feet about 12% above the bottom edge, centered. Transparent background.
```
```
Item A-13, file enemy_armored.png. Same style, camera and scale.
The heavy enemy "Armored": a wide, slow creature covered in thick stone plates with faint amber glowing cracks between them, short heavy legs, facing RIGHT. About 0.85 tiles tall and clearly the bulkiest of the three. It should read as "arrows bounce off this".
Feet about 12% above the bottom edge, centered. Transparent background.
```

---

## 4. 묶음 B — 카드 P0 (일러스트 8장 + 아이콘 시트 1장)

대화창 하나. "0. 공통 스타일" 다음에 아래 **B-00**을 먼저 붙여 넣는다(카드 그림은 투명이 아님).

```
Item B-00 (rule change for this chat only): the next images are CARD ILLUSTRATIONS, not sprites. Each is a square 1024x1024 painted scene, NOT transparent, with the main subject large and centered and a soft simple background in the shared palette. The important part must stay inside the center 70% because the edges will be cropped by a card frame. Still no text, numbers, frames or borders. Same style as before. Reply "OK".
```

| # | 파일명 | 카드 | 그림 내용(아래 블록) |
|---|---|---|---|
| B-01 | `card_C01_wall.png` | 방벽 | 돌벽이 쌓이며 길을 막는 장면 |
| B-02 | `card_C02_lwall.png` | ㄴ자 방벽 | ㄴ자로 꺾인 돌벽 |
| B-03 | `card_C03_arrow.png` | 화살탑 | 화살 한 발이 정확히 날아가는 순간 |
| B-04 | `card_C04_fire.png` | 화염탑 | 부채꼴 불길 |
| B-05 | `card_C05_mortar.png` | 박격포 | 포탄이 포물선을 그리며 날아감 |
| B-06 | `card_C06_frost.png` | 서리탑 | 얼어붙어 느려지는 적 |
| B-07 | `card_C07_repair.png` | 수리 | 기지 불빛이 다시 밝아짐 |
| B-08 | `card_C08_redraw.png` | 재정비 | 카드가 바람에 섞이는 손 없는 장면 |
| B-09 | `icons_sheet_a.png` | 아이콘 시트 | 3×3 아이콘 |

```
Item B-01, file card_C01_wall.png. Card illustration for "Wall": weathered stone blocks rising out of teal grass to form a short wall that blocks a dirt path, with a few small dark shadow creatures stopped and confused behind it. Calm daylight.
```
```
Item B-02, file card_C02_lwall.png. Card illustration for "L-Wall": a stone wall bent at a right angle in an L shape, seen from above at an angle, forcing a dirt path to turn the corner.
```
```
Item B-03, file card_C03_arrow.png. Card illustration for "Arrow Tower": close-up of the bronze crossbow launcher on a slim stone tower firing a single glowing arrow in a straight line toward one small shadow creature in the distance. Precise and focused.
```
```
Item B-04, file card_C04_fire.png. Card illustration for "Fire Tower": the copper fire tower spraying a wide fan-shaped burst of orange-coral flame across a path, several small shadow creatures inside the flame area. Exciting but not violent.
```
```
Item B-05, file card_C05_mortar.png. Card illustration for "Mortar": a chunky stone-and-bronze mortar launching a round shell high in an arc; the landing spot far away shows a soft orange impact ring on the ground.
```
```
Item B-06, file card_C06_frost.png. Card illustration for "Frost Tower": a pale obelisk's floating ice-blue crystal casting a cold mist; a small runner creature in front is coated in frost and visibly slowed, with frost trails behind it.
```
```
Item B-07, file card_C07_repair.png. Card illustration for "Repair": the golden-amber beacon on its stone platform glowing brighter again, small floating stone pieces snapping back into place around it, warm light spreading.
```
```
Item B-08, file card_C08_redraw.png. Card illustration for "Redraw": several blank playing cards (no symbols, no text on them) swirling in a gentle teal wind above a wooden map table, one card flying away and two new cards arriving. No hands, no people.
```
```
Item B-09, file icons_sheet_a.png. This one has a TRANSPARENT background. A 3x3 sheet of nine simple flat icons, each centered in its own equal cell with wide spacing, same line weight, readable at 32 pixels, no text:
row 1: (1) construction — a stone brick; (2) attack tower — a small tower silhouette; (3) tactic — a scroll.
row 2: (4) physical damage — an arrowhead; (5) fire damage — a flame; (6) cold damage — a snowflake crystal.
row 3: (7) single target — a crosshair dot; (8) area — three concentric rings; (9) supply — a small wooden crate with a golden band.
Each icon has a solid shape so it is not distinguished by color alone.
```

(기지 체력·보급 수치 옆 작은 아이콘, 경고 아이콘 등은 코드 아이콘으로 충분. 부족하면 묶음 B에 시트 하나를 더 추가한다.)

---

## 5. 묶음 C — P1 추가 (**대체됨**)

> **이 묶음은 `GPT이미지-요청서-카드2.md`로 대체됐다(2026-12-06).** 발전기·증폭기·C09~C12는 그 문서의 C1·C2 묶음에 들어 있다. 아래 글은 이력용으로만 남긴다. 이 블록으로 요청하지 않는다.

묶음 A 대화창을 이어 쓰거나, 새 대화창에서 "0. 공통 스타일" + **A-01 이미지를 첨부**하고 "이 이미지를 스타일 기준으로"라고 덧붙인다.

| # | 파일명 | 용도 |
|---|---|---|
| C-01 | `support_generator.png` | C09 발전기 (스프라이트, 투명) |
| C-02 | `support_amplifier.png` | C10 증폭기 (스프라이트, 투명) |
| C-03 | `card_C09_generator.png` | 발전기 카드 일러스트 |
| C-04 | `card_C10_amplifier.png` | 증폭기 카드 일러스트 |
| C-05 | `card_C11_overload.png` | 과부하 카드 일러스트 |
| C-06 | `card_C12_fortify.png` | 방어 개조 카드 일러스트 |

```
Item C-01, file support_generator.png. Same style, camera, lighting and scale as the reference tower image.
A support building "Generator" on a square stone base: a compact teal-copper machine with a softly spinning coil and four small glowing connector sockets, one facing each side (front, back, left, right), because it powers towers directly next to it. Height about 1.0 tile. No attack parts.
Base about 12% above the bottom edge, centered. Transparent background.
```
```
Item C-02, file support_amplifier.png. Same style, camera, lighting and scale.
A support building "Amplifier" on a square stone base: a short stone pillar topped with a bronze ring-shaped antenna that has a faint teal glow, as if extending the reach of nearby towers. Height about 1.0 tile. No attack parts. Keep within the shared palette (no strong violet).
Base about 12% above the bottom edge, centered. Transparent background.
```
카드 일러스트(C-03~C-06)는 묶음 B의 **B-00 규칙을 먼저** 붙여 넣고:
```
Item C-03, file card_C09_generator.png. Card illustration for "Generator": the teal-copper generator with glowing energy lines flowing into two arrow towers standing right beside it, making them fire faster.
```
```
Item C-04, file card_C10_amplifier.png. Card illustration for "Amplifier": the bronze ring antenna sending a soft widening teal ring outward over a neighboring tower, its reach visibly expanding.
```
```
Item C-05, file card_C11_overload.png. Card illustration for "Overload": a single tower glowing hot orange at the start of a battle, sparks and heat shimmer around it, as a short powerful burst.
```
```
Item C-06, file card_C12_fortify.png. Card illustration for "Fortify Core": new bronze armor plates and an extra stone ring being fitted around the golden beacon platform, making it bigger and sturdier.
```

---

## 6. 묶음 D — 대표 그림 (P1 데모·스토어 준비 때)

> 가칭 "DECK FORTRESS"가 확정되지 않았으므로 **글자 로고는 요청하지 않는다.** 글자는 나중에 폰트로 얹는다.

| # | 파일명 | 용도 | 크기 |
|---|---|---|---|
| D-01 | `app_icon.png` (= 확정본 `app_icon_v2_B.png`) | 앱·창 아이콘(Windows·Android·iOS·토스) | 1024 정사각, 불투명 |
| D-01w | `app_icon_v2_B_wide.png` | 안드로이드 원형(적응형) 아이콘용, 조금 멀리서 본 버전 | 1024 정사각, 불투명 |
| D-02 | `title_keyart.png` | 타이틀 화면·스토어 배경 | 1536×1024, 불투명 |
| D-03 | `logo_mark.png` | 글자 없는 심볼(로고 옆·로딩 화면) | 1024 정사각, 투명 |

### D-01 앱 아이콘 — v2 "카드 성벽" 안 확정 (제작자, 2026-12-06)

- **확정본**: `art-src/gpt/D/app_icon_v2_B.png`(안 B). 2팀이 이 파일을 `app_icon.png`로 넣는다.
- **1차 안을 버린 이유**: 기지·화살탑·방벽·빈 카드 1장을 늘어놓은 정물이라 **디펜스 게임으로 읽히지 않았다**(제작자 의견: 석기·건설 게임처럼 보임).
- **v2의 근거**(관리자팀 조사, 구글 플레이 디펜스 상위 아이콘): ① 큰 주인공 하나가 화면을 채움 ② 공격하는 순간 ③ 막아야 할 적이 보임. 카드 게임 아이콘은 펼친 카드를 쓰지만 **카드와 디펜스를 합친 아이콘은 없었고**, 그 빈자리를 노렸다.
- **요청 방식이 다르다**: 아이콘은 "투명 배경·물체 하나"용인 **0장 공통 스타일 블록을 붙이지 않는다.** 아래 블록만 새 대화창에 붙여 넣는다.
- 전체 근거·안 A/C·검수 기준 원문: `C:\Users\t0105\deckfortress-hq\art\D-01-앱아이콘-재요청서.md`(관리자팀). 받은 세 안과 프롬프트는 `art-src/gpt/D/`(git 제외)에 보관.

```
Make an original mobile game app icon for a strategy tower-defense game where you build your defenses by playing cards (working title "Deck Fortress"). 1024x1024, square, fully opaque background, do NOT round the corners (the store does that).

STYLE: polished, hand-painted stylized fantasy like a top-ranked mobile strategy game icon. Bold shapes, strong outlines of light, high contrast, rich saturated colors. It must read instantly at 48 pixels.
PALETTE: deep teal-to-dark-blue background with a strong radial glow behind the main subject. The player's things are warm gold, amber, bronze and grey stone. Enemies are purple-black with glowing amber eyes. Attack effects are orange-coral.
RULES: one big main subject that fills about 80% of the frame, slightly overlapping the edges is fine. Dynamic low camera angle, a moment of action, not a still life. No text, letters, numbers or logos. No humans. Do not copy or imitate any existing game's characters, logos or icons (for example Kingdom Rush, Clash Royale, Rush Royale, Bloons, Hearthstone). Friendly-looking monster, not scary or gory.

CONFIRMED DESIGN ("card wall"): A fan of four glowing cards stands upright like a castle wall, their top edges forming battlements. On top of the middle card stands a small stone tower with a golden glowing core crystal, firing an orange fire bolt downward. In the foreground, two round purple-black shadow monsters with glowing amber eyes bounce toward the card wall and are blocked. Strong golden rim light on the cards, dark teal background with a radial glow.
```

**D-01w 안드로이드 원형 아이콘용(제작자가 받는 중, 참고 문구)** — 같은 대화창에서 확정본을 첨부하고:
```
Same image and same design as the attached icon, but pulled back a little: the whole card wall, tower and both monsters must fit inside the central circle that covers about 66% of the width, with the background glow continuing to the edges. Nothing important outside that circle (Android crops icons to a circle). Same style, colors and lighting. 1024x1024, opaque, no text.
```
- 검수: 48px로 줄였을 때 카드·탑·적 중 둘 이상이 알아보이는가 / 원형으로 잘라도 카드 성벽과 적이 남는가.
```
Item D-02, file title_keyart.png. NOT transparent, landscape 3:2. A wide view of a small square-tiled battlefield in a calm teal valley: a winding path made by stone walls, several towers (arrow, fire, mortar, frost), the glowing golden beacon on the right, little shadow creatures entering from a stone arch on the left. Keep the CENTER area calm and low-detail (a logo and buttons will be placed there). Same three-quarter top-down orthographic view. No text, no UI. Inspired by, but not a copy of, any earlier concept image.
```
```
Item D-03, file logo_mark.png. Transparent background. A simple emblem with no letters: a shield shape made of stone with a playing card silhouette inside it and a small golden flame at the top. Flat, two or three tones, readable at 32 pixels.
```

**(선택) 카드 틀** — 코드로 그리기로 했지만 손그림 느낌이 필요하면:
```
Item D-04, file card_frame_base.png. Transparent background, portrait 2:3 (1024x1536). An empty card frame: thin bronze border with small stone corner pieces; a large transparent window in the upper 55% for the illustration; a plain parchment-colored lower area for text (leave it empty); a small round empty socket at the top-left for the cost number. No text, no symbols.
```

---

## 7. 묶음 E — 효과 텍스처 (선택)

코드 입자로 먼저 만들고, 밋밋할 때만 요청한다. 각 512×512로 생성, 투명, 흰 배경 금지.

| # | 파일명 | 내용 |
|---|---|---|
| E-01 | `fx_flame_puff.png` | 주황-코랄 불꽃 한 덩이(가운데, 가장자리 부드럽게 사라짐) |
| E-02 | `fx_frost_shard.png` | 얼음 결정 조각 3~4개 |
| E-03 | `fx_impact_ring.png` | 위에서 본 착탄 링(먼지+주황 빛) |
| E-04 | `fx_leak_burst.png` | 기지 피해 때 쓰는 짧은 금빛 파편 터짐 |

```
Item E-0X, file <파일명>. Transparent background, 512x512. A single soft game visual-effect sprite: <위 내용>. Centered, soft fading edges, no hard outline, no background, no text. Same palette.
```

---

## 8. 받은 그림 저장 위치와 기록

| 단계 | 위치 | 누가 |
|---|---|---|
| GPT 원본(1024px 그대로) | `art-src/gpt/<묶음>/<파일명>` 예: `art-src/gpt/A/tower_arrow.png` | 제작자 → 관리자팀이 저장소에 추가 |
| 게임용 가공본 | `public/art/<분류>/<파일명>` | 개발 2팀(잘라내기·축소·피벗 맞춤) |
| 기록 | `public/art/CREDITS.json` | 관리자팀(원본 추가 때) |

`<분류>` = `towers/`(화살·화염·박격·서리·지원 2) · `structures/`(방벽·기지·입구) · `tiles/` · `enemies/` · `cards/`(카드 일러스트) · `icons/` · `brand/`(앱 아이콘·타이틀·심볼) · `fx/`

- **확정(관리자팀, 2026-12-06)**: `art-src/gpt/<묶음>/` 원본은 **git에 넣지 않고 OneDrive에만 보관**한다. 커밋하는 것은 가공본 `public/art/<분류>/`와 `public/art/CREDITS.json`뿐이다.
- `CREDITS.json` 항목(기획서 14장 "공급처·라이선스·AI 생성 여부 기록"): `{ "file": "towers/tower_arrow.png", "source": "GPT 이미지", "aiGenerated": true, "date": "YYYY-MM-DD", "prompt": "이 문서의 항목 번호(A-01)", "edited": "축소·잘라내기" }`. Steam 콘텐츠 설문의 AI 생성 콘텐츠 공개에 그대로 쓴다.
- 도형 → 그림 교체는 파일명이 카드·적 ID와 1:1이라 코드 수정 없이 매핑 표(2팀)만 바꾸면 되도록 하는 것을 권장.

## 9. 받은 뒤 확인 (관리자팀·2팀)

- [ ] 투명 배경이 실제로 알파 채널인지(체크무늬가 그림으로 그려진 경우 다시 요청)
- [ ] 같은 묶음 안에서 시점·조명·크기가 맞는지(타워 4종을 나란히 놓고 확인)
- [ ] 64px로 줄였을 때 4종 타워·3종 적이 모양만으로 구별되는지(색맹 대비, 기획서 13장)
- [ ] 글자·로고·기존 게임과 닮은 부분이 없는지
- [ ] 바닥 타일 이어 붙였을 때 이음매가 안 보이는지
