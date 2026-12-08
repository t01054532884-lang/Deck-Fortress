# VIS-09 코어 검증 (개발 1팀, 2026-12-09)

코어 규칙·수치·저장 구조는 바꾸지 않았다(contentVersion m2-005 그대로). 추가한 것은 테스트, 부하 장면 파일, 장면을 여는 함수 하나다.

## 1. 결정성 — `tests/vis09-determinism.test.ts`

- **소스 검사**: `src/core`·`src/sim`·`src/content`에 다음이 없다.
  - `ui`·`platform` import
  - 브라우저 전역(window, document, localStorage, matchMedia, devicePixelRatio, requestAnimationFrame 등)
  - `Math.random()`과 시계(Date, performance.now)
  - → 스킨·품질 설정이 코어에 들어올 길이 없다.
- **같은 명령 다시 돌리기**: 1-9, 2-9(보스·입구 2개), 2-3을 seed를 정해 봇으로 둔다. 그 명령 기록을 아래 조건으로 다시 돌렸다.
  - 조건: 프레임 간격 1/60초 → 1/30초·1/120초, 배속 1 → 2, 매 프레임 view() 호출 있음/없음
  - 결과: 명령 결과, 이벤트 전체, 저장(SnapshotData), 최종 뷰가 모두 같다.
  - 렌더 품질을 낮추면 프레임 간격이 커지고, 스킨은 view()를 읽기만 하므로 두 경우 모두 여기에 들어간다.

## 2. 경로 회귀 — `tests/vis09-path.test.ts`

경로 검사에는 코어 grid.ts가 아닌 독립 BFS를 써서, 경로가 맞는지 따로 확인한다.

- **실제 스테이지 18곳(1-1~2-9)**: 첫 준비의 view.path(s)를 확인했다.
  - 입구에서 시작해 기지에서 끝난다.
  - 한 칸씩 이어지고, 막힌 칸이 없고, 최단 경로다.
  - 입구 2개 맵(2-3·2-4·2-6·2-8·2-9)은 입구마다 확인했고, 두 길이 만나면 그 뒤로는 같은 길이다(합류).
- **봇 배치 중 매 웨이브(1-9와 입구 2개 맵 5곳)**:
  - 준비 경로가 위 조건을 지킨다.
  - 전투 중 뷰 경로가 준비 때와 같다.
  - **적이 실제로 걷는 칸이 그린 경로와 같다**(입구별). 도약 중인 보스와 길 밖에 소환된 적은 뺐다.
- **설치·취소·철거(2-9)**:
  - 후보 미리보기의 paths가 설치 뒤 view.paths와 같다.
  - undo하면 처음 경로로 정확히 돌아간다.
  - 철거하면 그 건물이 없던 경로와 같고, 저장·불러오기 뒤에도 같다.
- **좁은 길(시험 맵, 1칸 틈)**:
  - 두 입구의 길이 틈에서 합류한다.
  - 틈 앞을 막으면 BLOCKS_PATH, `blockedSpawn [0,1]`로 거부된다.
  - 옆 칸 설치는 허용되고, 새 경로도 틈을 지난다.

## 3. 부하 재현 장면 — `src/content/scenes/*.json`, `src/core/loadScene.ts`

| 파일 | 장면 | 배속·시간 |
|---|---|---|
| `qa036.json` | 기본 맵 seed 36. 공격 타워 20기(C03·C04·C05·C06 5기씩, 길 양옆). 적 60마리 유지(체력 1e9, 기지 HP 1e9 → 끝나지 않음) | 2배속 60초 |
| `m2-boss-2-9.json` | 2-9(입구 2개) 기준 덱. 미로 봇이 W1~W7을 실제로 깬 판(seed 1)의 W8 준비 완료 상태(건물 22개). 열면 E07 보스 웨이브(도약·소환·잡몹) | 2배속 60초 |

**파일 형식**(`LoadSceneFile`):
```
{ format: 'deckfortress-load-scene', version: 1, id, title, note, contentVersion,
  speed: 1|2, measureSeconds, save: SaveData(PrepCheckpoint),
  keepAlive?: { count, enemyIds, hp, warmupTicks } }   // QA-036만
```
- `save`는 gameFactory.restore와 같은 저장 형식이다. 장면을 직접 만들 때도 준비 상태를 저장하면 된다.

**개발 메뉴에서 쓰는 법(2팀 제안)**:
```ts
import { openLoadScene } from './core';
import scene from './content/scenes/qa036.json';   // 개발 빌드에서만 동적 import 권장
const run = openLoadScene(content, scene);          // 복원 → 전투 시작 → (QA-036) 60마리 채우고 400틱 워밍업
// 매 프레임: run.game.advance(dt, scene.speed); run.afterAdvance(); render(run.game.view())
```
- **열지 못할 때**: 형식이 틀리거나 contentVersion이 다르면 `LoadSceneError('format' | 'content_version')`을 낸다.
- **콘텐츠 버전이 바뀌면**: `npm run scenes`로 다시 만든다. `tests/vis09-scenes.test.ts`가 버전 불일치를 잡는다.
- **헤드리스 측정**: `npm run bench`(QA-036)도 이제 같은 `qa036.json`을 연다. 기기 측정과 같은 장면이다.
- **keepAlive**: QA-036 전용 부하 장치다. 기지에 닿아 빠진 적만 입구에 다시 넣고, 적을 임의로 지우지는 않는다. 게임 규칙에는 들어가지 않는다.

## 4. api.ts

- api.ts는 바꾸지 않았다.
- `src/core/index.ts`에 `openLoadScene`·`LoadSceneError`·`LOAD_SCENE_FORMAT`·`LoadSceneFile`·`LoadSceneRun` 내보내기를 더했다(추가만).
- VIS-05/06에서 새 뷰 데이터가 필요하면 관리자 승인 뒤 1팀이 넣는다.
  - 후보 배치의 새 경로 비교는 이미 `preview().path(s)`에 있다. 위 경로 회귀 테스트가 "미리보기 = 설치 뒤 경로"를 보장한다.
