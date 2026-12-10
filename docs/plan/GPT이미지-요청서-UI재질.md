# GPT 이미지 요청서 — UI 재질·기지 단계 (묶음 G, 7장)

작성: 기획팀, 2026-12-10. 근거: `docs/plan/전장개선/참고게임-분석-001.md` 5·6·7장(총관리자, main b6b2176), 전장 개선 요청서 v1.0 5장, 기존 `GPT이미지-요청서.md` 0·2·8장, 묶음 F(`GPT이미지-요청서-전장환경.md`).
전달: 총관리자 → 제작자. **개발팀·기획팀은 그림을 만들지 않는다. Higgsfield 사용 없음.** 받는 순서는 아래 "받는 순서" 표(총관리자 2026-12-10).

**받는 순서 (총관리자 2026-12-10)**

| 순서 | 묶음·항목 | 언제 |
|---|---|---|
| 1 | ~~묶음 F 전체~~ | **보류**(3D 전환, 2026-12-11) |
| 2 | G-04·G-05 패널 판 2장 | **지금 받아도 됨** — 카드·HUD·패널은 3D에서도 DOM 그대로(총관리자 2026-12-11) |
| 3 | ~~G-06·G-07 기지 단계 2장~~ | **보류** — 3D 기지가 대신함(손상은 같은 모델에 텍스처 교체, 3D-전환-기획 2.2) |
| 4 | G-01~G-03 카드 재질 3장 | **보류** — 2팀이 코드로 카드 프레임 5종(탑 청동·건설 돌·덫 녹슨 철·전술 보라 수정·지원 초록 나무)을 그린 캡처를 본 뒤 받을지 총관리자가 정한다. 받기로 하면 녹슨 철·초록 나무 2장이 더 필요할 수 있다(그때 기획팀이 G-08·G-09로 추가) |

- 대화창 순서도 이 표를 따른다. 패널(G-04)을 먼저 받을 때는 G-04가 재질 견본의 기준이 된다(아래 5·6장 문구의 "G-01 기준"은 G-04로 바꿔 읽는다).

## 0. 필요 여부 판단 (총관리자 질문 ①②③)

| 후보 | 판단 | 이유 | 받을 것 |
|---|---|---|---|
| ① 카드 테두리 재질 3종 (청동·돌·보라 수정) | **필요 — 재질 견본으로만** | 분석 5장: 카드가 "웹 버튼 같음"이 큰 원인. 단, 틀 모양·두께·모서리·비용 방울·등급 보석은 **코드**로 그린다(VIS-07, 요청서 5장 "공통 프레임은 코드"). GPT로 완성 틀(9분할)을 받으면 세 장의 두께·모서리가 서로 안 맞아 AI 티가 더 난다. 그래서 **틀 안을 채울 이음매 없는 재질 견본**만 받는다 | G-01~G-03 (3장) |
| ② UI 패널용 나무·돌 판 2종 | **필요** | 분석 5장 "남색 단색 패널이 화면 절반"이 "AI·도형 티"의 1번 원인. 6.1-1 "반투명 나무·돌 판". 코드 그라데이션만으로는 재질이 안 나온다 | G-04~G-05 (2장) |
| ③ 기지 성물 단계 3장 (온전·금 감·깨짐) | **필요 — 2장만 새로** | 분석 6.3 "체력이 줄면 빛이 약해지고 금이 간다". **온전 = 지금 `core_beacon.png` 그대로**(새로 받으면 지금 그림과 달라짐). 새로 받는 건 같은 물체의 "금 감"·"깨짐" 2장. 빛 세기는 코드로 줄인다 | G-06~G-07 (2장) |

- 합계 **7장**. 돈 드는 일 없음(제작자 GPT). 카드 일러스트·새 탑·새 적은 이번에도 받지 않는다(대표 장면 승인 뒤).

## 1. AI 티를 줄이는 규칙 (묶음 F·G 공통)

총관리자 7장 규칙 + 승인 시트 기준을 요청 문구로 옮긴 것. 아래 "G-0" 블록과 묶음 F의 "F-0" 블록에 같은 내용이 들어 있다.

1. **한 묶음 = 같은 시점·같은 광원·같은 외곽선 굵기.** 묶음의 첫 장(기준)을 확정한 뒤 나머지는 기준 이미지를 첨부하고 "같은 외곽선 굵기, 같은 빛 방향"을 매번 붙인다.
2. **외곽선**: 기존 게임 그림(첨부한 `tower_arrow.png`)과 같은 굵기·색. 기준 그림에 굵은 외곽선이 없으면 새 그림에도 넣지 않는다. 한 장 안에서 굵기가 섞이면 다시 받는다.
3. **반짝이 금지**: 별 모양 반짝임, 렌즈 플레어, 빛 입자 흩뿌림, 모든 모서리의 하이라이트 금지. 발광은 지정한 곳(기지 수정 등)만.
4. **의미 없는 장식 금지**: 쓸모없는 리본·소용돌이 문양·과한 금테·작은 보석 박기·잔 볼트 금지. "왜 거기 있는지" 설명할 수 없는 장식은 빼 달라고 한다.
5. **글자 같은 낙서 금지**: 글자·숫자·룬·가짜 문자·서명·워터마크·문자처럼 보이는 긁힘 금지(문양은 단순한 원·선만).
6. **재질 밀도 통일**: 돌·청동·나무의 결 크기가 서로 비슷하게. 한 재질만 사진처럼 세밀하면 다시 받는다.
7. **받은 뒤 거르기**: 승인 시트(`docs/plan/전장개선/에셋-승인-시트.md`)의 시점·광원·재질(2장), 투명 경계(5장), 물체는 32/48/64px 흑백 실루엣(4장)으로 거른다. "그럴듯해 보임"만으로 통과시키지 않는다.

## 2. 쓰는 법 (제작자)
1. 새 GPT 대화창 하나. 기존 요청서 **"0. 공통 스타일"** → 아래 **"G-0"** 순서로 붙여 넣는다.
2. 첨부: `public/art/towers/tower_arrow.png`(스타일 기준), `public/art/base/core_beacon.png`(G-06·G-07 기준), 묶음 F를 받았다면 `tile_grass_1.png`.
3. 항목은 한 번에 하나씩. **G-01이 재질 견본의 기준**, G-06이 기지 단계의 기준.
4. 원본은 `art-src/gpt/G/<파일명>`(OneDrive, git 밖)에 저장해 총관리자에게 넘긴다. 가공은 2팀.

## 3. 크기 규격

| 항목 | GPT 생성 | 게임 사용(2팀 가공) | 배경 | 쓰는 법 |
|---|---|---|---|---|
| G-01~G-03 카드 재질 견본 | 1024×1024 | **256×256**, 이음매 없는 패턴 | 불투명, 4변 이음매 없음 | 코드가 그린 카드 테두리(두께 5~8px) 안을 패턴으로 채우고 코드로 안쪽 그림자·윗면 빛을 얹는다 |
| G-04~G-05 패널 판 | 1024×1024 | **256×256**, 이음매 없는 패턴 | 불투명, 4변 이음매 없음 | 패널 바탕에 패턴 + 코드로 어두운 반투명 막(글자 대비 4.5:1 이상) |
| G-06~G-07 기지 단계 | 1024×1024 | **256×256** (manifest `sprite`), 피벗 128·248 | 투명 | `core_beacon`과 같은 자리·크기(높이 1.3칸)로 바꿔 그림 |

- 기지 단계 바꾸는 시점(2팀 구현 제안, 규칙 아님): HP 100~51% 온전 / 50~21% 금 감 / 20% 이하 깨짐. 빛 세기(코드)는 HP에 비례해 연속으로 줄인다. 그림이 바뀌는 순간 작은 돌가루 효과(코드). 전투 수치·판정은 그대로.
- 기록: `public/art/ui/`(G-01~05), `public/art/base/`(G-06~07), `CREDITS.json`에 `"prompt": "G-xx"`.

---

## 4. G-0 추가 규칙 (공통 스타일 다음에 붙여 넣기)

```
Additional rules for this chat (UI materials and core damage states for the same game):
CONSISTENCY: Every image in this chat uses the same camera, the same soft light from the top-left, and the same outline weight as the attached reference image (tower_arrow.png). If the reference has no heavy outlines, do not add heavy outlines. Never mix outline thicknesses in one image.
MATERIAL DENSITY: Stone, bronze and wood should have similar, simple surface detail — hand-painted, not photographic. Readable when small.
NO AI CLUTTER: No sparkles, star glints, lens flares, floating light particles or glitter. No meaningless ornaments (ribbons, swirls, tiny gems, rows of bolts, gold trim everywhere). No letters, numbers, runes, fake writing, signatures or scratches that look like writing — if a pattern is needed, use only simple circles and lines.
CALM COLORS: Low saturation. Glow only where I ask for it.
Reply "OK" and wait for my first item.
```

## 5. 카드 테두리 재질 견본 3장 (G-01~G-03) — 불투명, 이음매 없음 — **보류(받는 순서 4)**

> 카드 프레임 종류가 5종(탑·건설·덫·전술·지원)으로 늘었다. 코드 프레임 캡처를 본 뒤 받을지 정하고, 받는다면 덫(녹슨 철)·지원(초록 나무) 견본을 같은 규칙으로 추가한다.

카드 종류 색 규칙(분석 6.1-4): **탑 = 청동, 방벽 = 돌, 전술 = 보라 수정.** 세 장은 밝기가 비슷해야 한다(종류는 색·재질로, 밝기로 구별하지 않음).

**G-01 청동 (기준)**
```
Item G-01, file mat_card_bronze.png. NOT transparent. This is the reference for G-02 and G-03.
A seamless, tileable square texture of aged bronze metal, seen straight on (flat, no perspective): warm brown-bronze with soft hand-painted wear and a little teal patina in small areas. Even lighting, no strong highlights, no bolts, no engravings, no letters. Medium brightness. All four edges must tile seamlessly. Simple enough to still read as "bronze" in a 6-pixel-wide border.
```

**G-02 돌**
```
Item G-02, file mat_card_stone.png. NOT transparent. Same scale of detail, same brightness and same painting style as G-01, and must also tile seamlessly.
Weathered grey stone texture with a few soft cracks and very slight moss tint, seen straight on. Even lighting, no carvings, no letters.
```

**G-03 보라 수정**
```
Item G-03, file mat_card_crystal.png. NOT transparent. Same scale of detail, same brightness and same painting style as G-01, and must also tile seamlessly.
Muted violet crystal texture: smooth faceted planes in calm purple with soft inner light, seen straight on. NO sparkles, NO star glints, NO glitter, no bright white highlights. Even lighting, no letters.
```

## 6. UI 패널 판 2장 (G-04~G-05) — 불투명, 이음매 없음

패널은 글자가 올라가는 바탕이다. **무늬가 글자보다 눈에 띄면 안 된다** — 대비가 낮고 결이 굵어야 한다. 코드가 위에 어두운 반투명 막을 덮는다.

**G-04 나무 판**
```
Item G-04, file mat_panel_wood.png. NOT transparent. Same style rules.
A seamless, tileable square texture of old dark wooden planks laid horizontally, seen straight on: warm dark brown, wide simple grain, soft gaps between planks, very low contrast. No nails, no metal bands, no knots that look like eyes, no letters. Even lighting. All four edges must tile seamlessly. It will sit behind white text, so keep it calm and dark.
```

**G-05 돌 판**
```
Item G-05, file mat_panel_stone.png. NOT transparent. Same style and brightness as G-04, and must tile seamlessly.
A seamless texture of smooth dark grey-teal stone slabs, seen straight on, with soft wide seams and very faint moss, very low contrast. No carvings, no letters. Even lighting.
```

## 7. 기지 단계 2장 (G-06~G-07) — 투명, 지금 기지와 같은 물체 — **보류(3D 기지가 대신함)**

**반드시 `core_beacon.png`를 첨부**하고 "이 그림과 똑같은 물체·시점·크기·위치"를 지킨다. 모양이 달라지면 HP가 줄 때 다른 건물로 바뀐 것처럼 보인다.

**G-06 금 간 기지 (기지 단계 기준)**
```
Item G-06, file core_beacon_cracked.png. Transparent background.
Redraw EXACTLY the attached core image (same object, same camera, same size, same position in the frame, same outline weight, same base 12% above the bottom edge) but damaged: two or three clear cracks in the stone platform, one small chip missing from the bronze cradle, and the golden crystal is dimmer with one visible crack line. Still clearly the same building. No smoke, no fire, no sparkles, no debris flying.
```

**G-07 깨진 기지**
```
Item G-07, file core_beacon_broken.png. Transparent background. Same as G-06 (same object, camera, size, position, outline).
Heavily damaged: the stone platform has big cracks and a few broken pieces lying right next to the base, the bronze cradle is bent on one side, and the crystal is split with only a weak warm glow inside. Still standing and recognizable as the same core. No smoke, no fire, no sparkles, nothing outside the tile.
```

---

## 8. 받은 뒤 확인 (총관리자·2팀)
- [ ] G-01~G-05: 2×2로 이어 붙였을 때 이음매·반복 얼룩 없음
- [ ] G-01~G-03: 카드 테두리 두께(48px 카드 기준 5~8px)로 줄였을 때 청동·돌·보라가 구별됨(흑백에서는 무늬 차이로)
- [ ] G-04~G-05: 코드 막을 덮은 뒤 흰 글자 대비 4.5:1 이상, 무늬가 글자보다 튀지 않음
- [ ] G-06~G-07: `core_beacon`과 번갈아 보여도 위치·크기·외곽선이 그대로(튀지 않음), 64px에서 "온전 / 금 감 / 깨짐"이 구별됨
- [ ] 1장의 AI 티 규칙 1~6 전부(반짝이·장식·글자 같은 낙서 없음, 외곽선 굵기 같음)
