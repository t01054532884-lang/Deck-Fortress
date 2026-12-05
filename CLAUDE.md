# 덱 포트리스 (Deck Fortress) — 팀 공통 규칙

덱 구성 × 공간 설계 × 자동 전투 싱글플레이 전략 디펜스. 기획 원본은 `docs/gdd/`
(`기획서_단일파일.html` = 기획서 v0.1, `data/` = 카드·적·웨이브·밸런스 JSON/CSV, `assets/` = 도면·콘셉트).
모든 답변·보고는 한국어로 한다.

## 확정된 결정 (2026-12-05 제작자)
- 엔진: **TypeScript + Vite** (Unity 아님). 전투 규칙·시뮬레이션은 UI와 완전히 분리한다.
- 플랫폼: Steam/Windows = **Electron**, iOS·Android = **Capacitor**, 앱인토스 = **웹 빌드**.
- 첫 시제품 목표: 12×8 맵 + 한 웨이브 → 다음 3가지를 실제로 확인한다.
  1. Windows 패키지(Electron)가 **개발 서버 없이** 실행된다.
  2. **저장·재개**가 된다(준비 스냅샷/전투 시작 체크포인트).
  3. **Android 실기기**에서 탭만으로 터치 배치가 잘 된다.
- 범위: 기획서 P0부터. P1/P2 기능(지원 건물·보상·강화·원정·결제·광고·로그인)은 미리 만들지 않는다.
- 그래픽(2026-12-06 확정): 도형·색·문자로 먼저 검증. 그림 소재는 기획팀이 GPT 이미지 요청서를 쓰고 제작자가 GPT로 만든다. Higgsfield는 꼭 필요한 것만 관리자팀이 생성, 총 100크레딧 이하. 개발팀은 그림 생성 도구를 쓰지 않는다.
- 수치·규칙은 `docs/gdd/data/*.json`을 그대로 쓰고, 코드에 하드코딩하지 않는다.

## 팀 구조
| 팀 | 세션 | 맡는 일 | 상태 파일 |
|---|---|---|---|
| 관리자팀 | 메인 세션 | 총괄, 우선순위, 간단한 승인, 개발 브랜치 검토·main 병합, 제출 | `admin.json` |
| 기획팀 | 별도 세션 | 기획서 보완(모호한 규칙 확정안), 결정 기록, 플레이테스트 계획, P1 이후 명세 | `plan.json` |
| 개발 1팀 | 별도 worktree | **코어**: `src/core` `src/sim` `src/content` + `tests` (도메인·명령·경로·덱·시뮬레이션·저장 직렬화) | `dev1.json` |
| 개발 2팀 | 별도 worktree | **화면·플랫폼**: `src/ui` `src/platform` + Electron·Capacitor 셸, 입력/터치, 패키징·실기기 검증 | `dev2.json` |

- 상태 파일 위치: `C:\Users\t0105\deckfortress-hq\status\` (저장소 밖, 모든 worktree에서 같은 파일). 형식은 그 폴더 README.md.
- 상태 JSON은 **BOM 없이** 저장한다(PowerShell 5.1 `Out-File -Encoding utf8` 금지 → node 또는 `[IO.File]::WriteAllText(path, text, [Text.UTF8Encoding]::new($false))`).
- 보고 규칙: 일을 시작·끝내거나 막히면 ① 자기 상태 JSON 갱신 ② 관리자팀 세션에 메시지(완료물 경로·브랜치·승인할 것 포함).
- 개발팀은 자기 브랜치에만 커밋하고 main에 직접 병합·푸시하지 않는다. 병합은 관리자팀만.
- 1팀·2팀은 서로의 폴더를 고치지 않는다. 경계 계약(`src/core/api.ts`)을 바꿔야 하면 관리자팀에 먼저 알리고, 1팀이 수정한다.
- 기획팀은 `docs/plan/`, `docs/decisions/`만 고친다. 규칙을 바꾸는 제안은 관리자팀 요약 → 제작자 승인 뒤 `docs/gdd/data`에 반영.

## 저장소
- GitHub: https://github.com/t01054532884-lang/Deck-Fortress (main은 관리자팀만 푸시).
- 개발팀 브랜치는 각자 원격에 푸시해도 된다(`git push -u origin <브랜치>`). main 강제 푸시 금지.

## 승인 범위
- 관리자팀이 검토·승인(2026-12-05 제작자 위임, 제작자 기다리지 말 것): 작업 순서, 기획 세부·모호 규칙 확정안, 버그 수정 방향, 라이브러리 추가(무료·오픈소스), 계약(api.ts) 변경, 브랜치 병합.
- 제작자 승인 필요: 돈(스토어 등록비·유료 소재·구독), 계정·키 생성, 새 기능·큰 밸런스 변경, 가격·과금, Higgsfield 등 크레딧 사용.

## 코드 구조 (기획서 16장 대응)
- `src/core` 도메인 타입·명령 트랜잭션·실행 취소·경로(BFS 거리장)·덱 더미·보급·PRNG. DOM/Electron/Capacitor 참조 금지.
- `src/sim` 고정 20Hz 틱 시뮬레이션(스폰→상태 만료→공격→사망→이동→누출→패배 우선→성공). core만 참조.
- `src/content` `docs/gdd/data` JSON 로드·검증.
- `src/ui` 렌더·입력·HUD. 상태는 core가 낸 뷰/이벤트로만 그리고 직접 바꾸지 않는다.
- `src/platform` 저장소(localStorage/파일/Capacitor Preferences)·앱 생명주기. `IPlatformServices` 뒤에 숨긴다.
- 테스트: `npm test`(vitest). 기획서 QA-001~036 중 로직 항목은 1팀이 자동 테스트로 만든다.
