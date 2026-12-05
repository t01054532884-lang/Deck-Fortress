# GPT 이미지 요청서 — 카드 2차 (새 카드 32종)

작성: 기획팀, 2026-12-06. 근거: `카드-40종-구성안-001.md`(카드 목록·ID), 기존 `GPT이미지-요청서.md`(공통 스타일·규격·묶음 A·B 화풍), 확정 앱 아이콘 v2 "카드 성벽"(진한 금빛·청록 분위기).
**기존 요청서의 묶음 C(지원 건물 2 + C09~C12)는 이 문서로 대체한다.**

---

## 맨 먼저 읽기 — 사용법

### 묶음과 장수

| 순서 | 묶음 | 내용 | 카드 | 이미지 장수 | 저장 위치 |
|---|---|---|---|---|---|
| **1 (지금)** | **C1** | 1차 플레이테스트 세트에 새로 들어가는 카드 | 8종 (전부 건물) | **16장** (스프라이트 8 + 일러스트 8) | `art-src/gpt/C1/` |
| 2 | C2 | 나머지 일반·희귀 | 13종 (건물 7·방벽 2·전술 4) | **20장** (스프라이트 7 + 일러스트 13) | `art-src/gpt/C2/` |
| 3 | C3 | 영웅·전설 | 11종 (영웅 7 + 전설 4) | **19장** (스프라이트 8 + 일러스트 11) | `art-src/gpt/C3/` |
| | | | **32종** | **55장** | |

- I자·T자 방벽은 기존 방벽 블록(A-05/A-06)을 이어 붙여 쓰므로 **스프라이트를 받지 않는다**(일러스트만).
- 금빛 테·등급 보석·카드 틀·비용 숫자는 **코드로 그린다**. 그림에는 넣지 않는다.

### 대화창 진행 (한 대화창에 8~10장까지)

한 대화창에서 오래 받으면 화풍이 조금씩 흐려진다. **스프라이트와 일러스트는 대화창을 나눈다.**

| 대화창 | 붙여 넣는 순서 | 받는 장수 |
|---|---|---|
| C1-가 (스프라이트) | ① 0장 공통 스타일 → ② `art-src/gpt/A/tower_arrow.png` **첨부** + S-REF 블록 → ③ 항목을 하나씩 | 8 |
| C1-나 (일러스트) | ① 0장 공통 스타일 → ② `art-src/gpt/B/card_C03_arrow.png` **첨부** + I-REF 블록 → ③ 항목을 하나씩 | 8 |
| C2-가 / C2-나 | 위와 같음 (C2-나는 13장이라 7번째부터 새 대화창 C2-다로 나눠도 됨) | 7 / 13 |
| C3-가 / C3-나 | 위와 같음 (C3-나는 영웅 7 → 새 대화창에서 전설 4) | 8 / 11 |

- 항목은 **한 번에 하나씩** 붙여 넣고 한 장씩 받는다(한 장에 여러 개 모으지 않음).
- 마음에 안 들면 같은 항목을 "Again, same item, closer to the reference style"로 다시 받는다.
- 각 대화창의 첫 장이 기준(A-01·B-03)과 어울리는지 먼저 보고, 어울리면 이어서 받는다.

### 파일명 규칙

| 종류 | 규칙 | 예 |
|---|---|---|
| 카드 일러스트 | `card_<카드ID>_<영문이름>.png` | `card_R01_pierce.png` |
| 공격탑 스프라이트 | `tower_<영문이름>.png` | `tower_pierce.png` |
| 지원 건물 스프라이트 | `support_<영문이름>.png` | `support_resonator.png` |
| 방벽·덫·구조물 스프라이트 | `structure_<영문이름>.png` / `trap_<영문이름>.png` | `trap_spikes.png` |

받은 원본은 위 이름 그대로 `art-src/gpt/<묶음>/`에 넣는다(기존 8장 규칙과 같음: 원본은 OneDrive만, git 제외 / 가공은 2팀).

---

## 0. 공통 스타일 (모든 대화창 맨 처음 — 기존 요청서 0장과 같은 글)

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

### S-REF — 스프라이트 대화창 기준 (A-01 화살탑 이미지를 첨부하고)

```
The attached image is our approved STYLE REFERENCE for building sprites (the Arrow Tower). Every building in this chat must match it exactly: same camera angle, same stone base size and shape, same lighting from the top-left, same soft contact shadow, same line softness and color calmness. 1024x1024, transparent background, the base sits about 12% above the bottom edge and is centered horizontally. Heights are given in tiles (the attached tower is about 1.3 tiles tall). Reply "OK".
```

### I-REF — 일러스트 대화창 기준 (B-03 화살탑 카드 그림을 첨부하고)

```
Rule change for this chat: the next images are CARD ILLUSTRATIONS, not sprites. The attached image is our approved card illustration style. Each new image is a square 1024x1024 painted scene, NOT transparent, with the main subject large and centered and a soft simple background in the shared palette. Keep the important part inside the center 70% because the edges will be cropped by a card frame. A little richer light than the sprites is welcome: deep teal shadows and warm golden rim light, like a polished mobile strategy game. Still no text, numbers, frames, borders or card shapes. Reply "OK".
```

---

## 1. 묶음 C1 — 1차 플레이테스트 새 카드 (16장, 먼저 요청)

| # | 카드 | 등급 | 스프라이트 | 일러스트 | 크기(칸 높이) |
|---|---|---|---|---|---|
| C1-01 | N01 보강 성벽 | 일반 | `structure_buttress_wall.png` | `card_N01_buttress.png` | 0.8 |
| C1-02 | N04 연사탑 | 일반 | `tower_rapid.png` | `card_N04_rapid.png` | 1.1 |
| C1-03 | N08 동력 기둥 | 일반 | `support_power_pylon.png` | `card_N08_pylon.png` | 1.0 |
| C1-04 | C09 발전기 | 희귀 | `support_generator.png` | `card_C09_generator.png` | 1.0 |
| C1-05 | R01 관통탑 | 희귀 | `tower_pierce.png` | `card_R01_pierce.png` | 1.3 |
| C1-06 | R03 독탑 | 희귀 | `tower_poison.png` | `card_R03_poison.png` | 1.2 |
| C1-07 | R04 가시 덫 | 희귀 | `trap_spikes.png` | `card_R04_spikes.png` | 0.2 (바닥에 붙음) |
| C1-08 | H02 공명로 | 영웅 | `support_resonator.png` | `card_H02_resonator.png` | 1.2 |

### C1-가: 스프라이트 8장 (0장 → A-01 첨부 + S-REF → 아래 하나씩)

```
Item C1-01s, file structure_buttress_wall.png.
A "Buttress Wall": one square wall block that fills exactly one floor tile, like our plain stone wall but reinforced — thick stone blocks with bronze corner braces and a small bronze shield-plate on the front face. About 0.8 tiles tall. Its sides stay straight so it can line up with plain wall blocks. No towers, no banners.
```
```
Item C1-02s, file tower_rapid.png.
A "Rapid Tower": a short, stocky stone tower with a bronze turret holding three small crossbow arms stacked side by side, a little ammo drum on the side. About 1.1 tiles tall, shorter and wider than the Arrow Tower. Busy and quick-firing feel, but idle (no projectiles).
```
```
Item C1-03s, file support_power_pylon.png.
A "Power Pylon": a simple, cheap support post — a thin stone pillar wrapped with a copper coil and one small teal glowing node on top. About 1.0 tile tall. Clearly humbler and smaller than a full machine. No attack parts.
```
```
Item C1-04s, file support_generator.png.
A support building "Generator": a compact teal-copper machine with a softly spinning coil and four small glowing connector sockets, one facing each side (front, back, left, right), because it powers towers directly next to it. About 1.0 tile tall. No attack parts.
```
```
Item C1-05s, file tower_pierce.png.
A "Piercing Tower": a tall stone tower with a long horizontal bronze ballista on top, its heavy spear-bolt loaded and pointing straight ahead. A long, narrow silhouette that suggests firing in one straight line. About 1.3 tiles tall. Idle, no projectile.
```
```
Item C1-06s, file tower_poison.png.
A "Poison Tower": a stone tower holding a round glass-and-bronze vat of murky green-teal liquid with a short spout on top, a few drips on the base. About 1.2 tiles tall. Use a muted moss-green, not neon, so it stays in the calm palette and is clearly different from the frost tower's icy blue.
```
```
Item C1-07s, file trap_spikes.png.
"Spike Trap": a flat square trap that lies on the floor tile — a low bronze-and-stone plate with rows of short sharp stone spikes poking up. Only about 0.2 tiles tall; enemies walk over it. It must look clearly flat and walkable, not like a wall.
```
```
Item C1-08s, file support_resonator.png.
A "Resonance Furnace": a round stone furnace with three bronze tuning-fork prongs on top, each glowing a different soft color (warm orange, icy blue, moss green), meeting in a small golden spark in the middle. About 1.2 tiles tall. It should feel like it links different kinds of towers together. No attack parts.
```

### C1-나: 일러스트 8장 (0장 → B-03 첨부 + I-REF → 아래 하나씩)

```
Item C1-01i, file card_N01_buttress.png. Card illustration for "Buttress Wall": a stone wall with bronze braces standing in a winding path, and an arrow tower right behind it glowing slightly brighter, as if the wall protects and boosts it. Small shadow creatures blocked in front.
```
```
Item C1-02i, file card_N04_rapid.png. Card illustration for "Rapid Tower": a stocky triple-crossbow turret firing a quick burst of three small glowing bolts at a nearby runner creature. Energetic, short range, close-up.
```
```
Item C1-03i, file card_N08_pylon.png. Card illustration for "Power Pylon": a humble copper-coil pillar sending a thin teal energy thread into the tower beside it, the tower's launcher glowing a little. Simple, cheap, helpful mood.
```
```
Item C1-04i, file card_C09_generator.png. Card illustration for "Generator": the teal-copper generator with glowing energy lines flowing into two arrow towers standing right beside it, making them fire faster.
```
```
Item C1-05i, file card_R01_pierce.png. Card illustration for "Piercing Tower": a heavy ballista bolt flying in a perfectly straight line down a narrow stone corridor, passing through a row of three small shadow creatures lined up in the path. Strong sense of one direction.
```
```
Item C1-06i, file card_R03_poison.png. Card illustration for "Poison Tower": a vat tower splashing a cloud of muted green mist onto a big armored stone-plated creature; the mist seeps between its plates. The creature looks uncomfortable, not hurt or gory.
```
```
Item C1-07i, file card_R04_spikes.png. Card illustration for "Spike Trap": a group of small shadow creatures hopping awkwardly over a flat plate of stone spikes set into a dirt path, a stone wall guiding them onto it.
```
```
Item C1-08i, file card_H02_resonator.png. Card illustration for "Resonance Furnace": the three-pronged furnace in the middle, with three different towers around it (a fire tower, a frost tower and an arrow tower), each connected to it by a ribbon of its own color, the colors weaving together into a golden spark. Rich, special-looking.
```

---

## 2. 묶음 C2 — 나머지 일반·희귀 (20장)

| # | 카드 | 등급 | 스프라이트 | 일러스트 |
|---|---|---|---|---|
| C2-01 | N02 I자 방벽 | 일반 | (방벽 블록 재사용) | `card_N02_iwall.png` |
| C2-02 | N03 장궁탑 | 일반 | `tower_longbow.png` | `card_N03_longbow.png` |
| C2-03 | N05 감시 초소 | 일반 | `tower_watchpost.png` | `card_N05_watchpost.png` |
| C2-04 | N06 비상 보급 | 일반 | — (전술) | `card_N06_supply.png` |
| C2-05 | N07 임시 목책 | 일반 | `structure_palisade.png` | `card_N07_palisade.png` |
| C2-06 | C10 증폭기 | 희귀 | `support_amplifier.png` | `card_C10_amplifier.png` |
| C2-07 | C11 과부하 | 희귀 | — (전술) | `card_C11_overload.png` |
| C2-08 | C12 방어 개조 | 희귀 | — (전술) | `card_C12_fortify.png` |
| C2-09 | R02 번개탑 | 희귀 | `tower_lightning.png` | `card_R02_lightning.png` |
| C2-10 | R05 T자 방벽 | 희귀 | (방벽 블록 재사용) | `card_R05_twall.png` |
| C2-11 | R06 냉기 안개 | 희귀 | — (전술) | `card_R06_frostfog.png` |
| C2-12 | R07 연결 도관 | 희귀 | `support_conduit.png` | `card_R07_conduit.png` |
| C2-13 | R08 화약통 | 희귀 | `structure_powder_keg.png` | `card_R08_keg.png` |

### C2-가: 스프라이트 7장 (0장 → A-01 첨부 + S-REF)

```
Item C2-02s, file tower_longbow.png.
A "Longbow Tower": the tallest, slimmest tower — a narrow stone spire with a small lookout platform and a long bronze bow mounted on top. About 1.5 tiles tall. It should read as "shoots very far, slowly".
```
```
Item C2-03s, file tower_watchpost.png.
A "Watch Post": a cheap little wooden-and-stone lookout on a small base, with a tiny crossbow and a teal flag. About 0.9 tiles tall, clearly smaller and humbler than the Arrow Tower.
```
```
Item C2-05s, file structure_palisade.png.
A "Temporary Palisade": one tile of sharpened wooden stakes tied with rope on a thin dirt mound, quick and makeshift (it disappears after one wave). About 0.7 tiles tall. Sides straight so it can sit next to stone wall blocks.
```
```
Item C2-06s, file support_amplifier.png.
A support building "Amplifier": a short stone pillar topped with a bronze ring-shaped antenna that has a faint teal glow, as if extending the reach of nearby towers. About 1.0 tile tall. No attack parts. Keep within the shared palette (no strong violet).
```
```
Item C2-09s, file tower_lightning.png.
A "Lightning Tower": a stone tower with a copper rod and two bronze rings at the top, a tiny pale-gold electric spark held between them. About 1.4 tiles tall. Idle, no bolts.
```
```
Item C2-12s, file support_conduit.png.
A "Link Conduit": a low square stone block with bronze pipes running straight through it from one side to the opposite side, with a soft teal glow flowing inside. About 0.8 tiles tall. It looks like it passes energy along from a neighbor to the next building.
```
```
Item C2-13s, file structure_powder_keg.png.
A "Powder Keg": one sturdy wooden barrel with bronze bands and a short fuse, sitting on a small stone slab. About 0.6 tiles tall. Friendly cartoon look, no flame yet.
```

### C2-나: 일러스트 13장 (0장 → B-03 첨부 + I-REF; 7장 받은 뒤 새 대화창으로 나눠도 됨)

```
Item C2-01i, file card_N02_iwall.png. Card illustration for "I-Wall": a straight two-block stone wall dropping into place across a path, forcing the path to make a long detour around it.
```
```
Item C2-02i, file card_N03_longbow.png. Card illustration for "Longbow Tower": from the top of a very tall slim spire, a single long arrow flying over a wide valley toward a tiny shadow creature far away. Feeling of great distance.
```
```
Item C2-03i, file card_N05_watchpost.png. Card illustration for "Watch Post": a small wooden lookout with a teal flag at the edge of a path, its little crossbow pointing at a shadow creature, a bigger tower in the background slightly brighter thanks to it.
```
```
Item C2-04i, file card_N06_supply.png. Card illustration for "Emergency Supply": a wooden crate with a golden band dropping onto the battlefield on a small parachute of teal cloth, golden light spilling from its lid.
```
```
Item C2-05i, file card_N07_palisade.png. Card illustration for "Temporary Palisade": sharpened wooden stakes quickly hammered into the ground across a path, with rope and a few spare stakes lying around, a shadow creature bumping into it.
```
```
Item C2-06i, file card_C10_amplifier.png. Card illustration for "Amplifier": the bronze ring antenna sending a soft widening teal ring outward over a neighboring tower, its reach visibly expanding.
```
```
Item C2-07i, file card_C11_overload.png. Card illustration for "Overload": a single tower glowing hot orange at the start of a battle, sparks and heat shimmer around it, as a short powerful burst.
```
```
Item C2-08i, file card_C12_fortify.png. Card illustration for "Fortify Core": new bronze armor plates and an extra stone ring being fitted around the golden beacon platform, making it bigger and sturdier.
```
```
Item C2-09i, file card_R02_lightning.png. Card illustration for "Lightning Tower": a pale-gold lightning bolt leaping from a copper-rod tower to one shadow creature and then jumping on to a second one next to it. Bright but not blinding.
```
```
Item C2-10i, file card_R05_twall.png. Card illustration for "T-Wall": a T-shaped stone wall seen from above at an angle, splitting a path so it has to wind around three sides.
```
```
Item C2-11i, file card_R06_frostfog.png. Card illustration for "Frost Fog": a cold pale-blue mist rolling over the whole battlefield path at the start of a battle; several small creatures inside it moving slowly, frost on their backs.
```
```
Item C2-12i, file card_R07_conduit.png. Card illustration for "Link Conduit": a row of buildings — a generator, a stone conduit block, and an arrow tower — with teal energy flowing from the generator through the conduit to the tower on the far side.
```
```
Item C2-13i, file card_R08_keg.png. Card illustration for "Powder Keg": a wooden powder keg in the path bursting in a round puff of orange-coral smoke and sparks as a group of small shadow creatures tumbles away comically. No gore.
```

---

## 3. 묶음 C3 — 영웅·전설 (19장)

| # | 카드 | 등급 | 스프라이트 | 일러스트 |
|---|---|---|---|---|
| C3-01 | H01 성벽 포대 | 영웅 | `tower_rampart_battery.png` | `card_H01_rampart.png` |
| C3-02 | H03 용광로 | 영웅 | `support_forge.png` | `card_H03_forge.png` |
| C3-03 | H04 지휘소 | 영웅 | `support_command.png` | `card_H04_command.png` |
| C3-04 | H05 서리 결정로 | 영웅 | `support_frost_core.png` | `card_H05_frostcore.png` |
| C3-05 | H06 보급 창고 | 영웅 | `support_depot.png` | `card_H06_depot.png` |
| C3-06 | H07 집중 사격 | 영웅 | — (전술) | `card_H07_focusfire.png` |
| C3-07 | H08 거울탑 | 영웅 | `tower_mirror.png` | `card_H08_mirror.png` |
| C3-08 | L01 장성의 심장 | 전설 | `support_wall_heart.png` | `card_L01_wallheart.png` |
| C3-09 | L02 쌍둥이 설계도 | 전설 | — (전술) | `card_L02_twin.png` |
| C3-10 | L03 이동 요새 | 전설 | — (전술) | `card_L03_moving.png` |
| C3-11 | L04 과부하 발전소 | 전설 | `support_overdrive_plant.png` | `card_L04_overdrive.png` |

### C3-가: 스프라이트 8장 (0장 → A-01 첨부 + S-REF)

```
Item C3-01s, file tower_rampart_battery.png.
A "Rampart Battery": a heavy cannon tower built INTO a section of stone wall — a squat stone bastion with crenellations and a short bronze cannon peeking out. About 1.2 tiles tall. It should look like it belongs among walls.
```
```
Item C3-02s, file support_forge.png.
A "Forge": a round stone furnace with a glowing orange-coral mouth, a bronze chimney and small bellows. About 1.2 tiles tall. Warm, heavy, industrial but friendly. No attack parts.
```
```
Item C3-03s, file support_command.png.
A "Command Post": a small stone tent-like pavilion with a teal canvas roof, a bronze spyglass on a stand and a tall signal pole with a golden pennant. About 1.2 tiles tall. No humans.
```
```
Item C3-04s, file support_frost_core.png.
A "Frost Core": a squat stone ring holding a large slowly rotating icy-blue crystal cluster, cold mist pooling on the base. About 1.1 tiles tall. Clearly a support building, different from the slim Frost Tower obelisk.
```
```
Item C3-05s, file support_depot.png.
A "Supply Depot": a small stone storehouse with a wooden door, stacks of crates with golden bands and a little pulley crane. About 1.0 tile tall.
```
```
Item C3-07s, file tower_mirror.png.
A "Mirror Tower": a slim stone tower crowned with a large round polished bronze mirror on a swivel, reflecting a soft teal-gold sheen. About 1.3 tiles tall.
```
```
Item C3-08s, file support_wall_heart.png.
LEGENDARY building "Heart of the Great Wall": a monolith of ancient stone wall blocks rising to a point, with a large warm golden heart-shaped crystal set in its center and thin golden veins running down into the ground. About 1.4 tiles tall. Majestic and rare-looking through shape and light alone (no frames, no symbols).
```
```
Item C3-11s, file support_overdrive_plant.png.
LEGENDARY building "Overdrive Plant": a tall bronze-and-stone power plant with two big copper coils, a glowing orange-gold core window and small cooling fins with faint steam. About 1.4 tiles tall. Powerful but a little unstable-looking. Majestic through shape and light alone.
```

### C3-나: 일러스트 11장 (0장 → B-03 첨부 + I-REF; 영웅 7장 → 새 대화창에서 전설 4장)

```
Item C3-01i, file card_H01_rampart.png. Card illustration for "Rampart Battery": a long stone wall with a bastion cannon tower set into it, firing a heavy round shot over the battlements at creatures following the wall's path.
```
```
Item C3-02i, file card_H03_forge.png. Card illustration for "Forge": a glowing stone furnace pumping orange-hot heat through bronze pipes into a fire tower and a mortar beside it, their flames and shells burning brighter.
```
```
Item C3-03i, file card_H04_command.png. Card illustration for "Command Post": a teal-roofed command pavilion raising a golden signal flag; three towers around it all turning to aim at one big armored creature in the path.
```
```
Item C3-04i, file card_H05_frostcore.png. Card illustration for "Frost Core": a rotating ice crystal cluster sending cold blue light into an arrow tower and a fire tower next to it, their shots now leaving frosty trails on the creatures they hit.
```
```
Item C3-05i, file card_H06_depot.png. Card illustration for "Supply Depot": a busy little stone storehouse between two towers, golden-banded crates stacking up beside it, warm evening light, a feeling of preparing for the next wave.
```
```
Item C3-06i, file card_H07_focusfire.png. Card illustration for "Focus Fire": several different towers firing at the same moment, all their shots (arrow, flame, shell) converging on one glowing target point on the path.
```
```
Item C3-07i, file card_H08_mirror.png. Card illustration for "Mirror Tower": the bronze mirror tower catching a burst of orange flame from the fire tower next to it and reflecting a copy of it toward the path.
```

전설 4장 — **새 대화창**에서 0장 → B-03 첨부 + I-REF → 아래 L-RULE → 항목:

```
L-RULE: The next four are LEGENDARY cards. Make them feel rare and grand using only composition and light: a bigger main subject, a low dramatic camera, deep teal background with a strong radial golden glow behind the subject, warm gold and amber rim light (like our "card wall" app icon mood). Do NOT draw any frame, border, gem, badge, symbol or text — the game adds the golden frame. Reply "OK".
```
```
Item C3-08i, file card_L01_wallheart.png. Legendary card "Heart of the Great Wall": a towering ancient wall with a golden heart crystal at its center, golden veins spreading along every wall block and lighting up the towers standing next to the wall.
```
```
Item C3-09i, file card_L02_twin.png. Legendary card "Twin Blueprint": a glowing golden blueprint sheet unrolling in the air, and from it a translucent golden copy of a tower forming on a distant tile, the original tower standing far away on the other side.
```
```
Item C3-10i, file card_L03_moving.png. Legendary card "Moving Fortress": a stone tower lifted off the ground by golden light and gliding to a new tile between waves, its old footprint still faintly glowing on the ground.
```
```
Item C3-11i, file card_L04_overdrive.png. Legendary card "Overdrive Plant": a power plant blazing with orange-gold energy, lightning-like arcs feeding the towers around it into a huge burst of fire, steam venting from its cooling fins.
```

---

## 4. 받은 뒤 확인 (관리자팀·2팀)

- [ ] 투명 배경이 진짜 알파인지(체크무늬 그림이면 다시 요청)
- [ ] 새 탑을 기존 화살·화염·박격·서리탑과 나란히 놓고 64px로 줄였을 때 **모양만으로** 구별되는지(색 말고 실루엣)
- [ ] 독탑(이끼 초록)과 서리탑(얼음 파랑), 관통탑과 장궁탑이 헷갈리지 않는지
- [ ] 가시 덫·화약통이 방벽(통행 불가)과 다르게 보이는지
- [ ] 전설 일러스트에 틀·보석·글자가 그려지지 않았는지
- [ ] 저장 위치 `art-src/gpt/C1|C2|C3/`, `public/art/CREDITS.json`에 항목 번호(예 `C1-05s`) 기록
