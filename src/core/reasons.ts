// R-12 거절 사유 코드. 코어는 영문 코드만 돌려주고, 화면 문구는 UI가 매핑한다.
// 아래 순서가 우선순위다(여러 사유가 겹치면 위쪽 하나만). 문구는 기획팀 제안 — UI가 바꿔 써도 된다.
import type { RejectReason } from './api';

export const REASON_TEXT: Record<RejectReason, string> = {
  NOT_PREP: '전투 중에는 사용할 수 없습니다',
  DUPLICATE_COMMAND: '', // 표시 안 함(더블 탭)
  INVALID_COMMAND: '명령 형식이 올바르지 않습니다',
  CARD_NOT_IN_HAND: '손에 없는 카드입니다',
  CARD_UNAVAILABLE: '이번 버전에서 쓸 수 없는 카드입니다',
  NO_SUPPLY: '보급이 부족합니다',
  OUT_OF_BOUNDS: '전장 밖입니다',
  ON_SPAWN: '입구에는 지을 수 없습니다',
  ON_CORE: '기지에는 지을 수 없습니다',
  OCCUPIED: '이미 건물이 있습니다',
  BLOCKS_PATH: '적의 길을 완전히 막을 수 없습니다',
  TRAP_NEAR_SPAWN_CORE: '입구·기지 바로 옆에는 덫을 놓을 수 없습니다',
  TOWER_CAP: '공격 타워는 최대 20기입니다',
  SUPPORT_CAP: '지원 건물은 최대 6기입니다',
  LIMIT_REACHED: '이 카드는 더 쓸 수 없습니다(사용 횟수 끝)',
  NO_TARGET_TOWER: '대상이 될 공격탑이 없습니다',
  CORE_FULL_HP: '기지 체력이 가득 찼습니다',
  REDRAW_USED: '이번 웨이브에 이미 사용했습니다',
  REDRAW_NO_OTHER_CARD: '보낼 다른 카드가 없습니다',
  REDRAW_NOTHING_TO_DRAW: '뽑을 카드가 없습니다',
  MULLIGAN_KEEPS_LAST_ATTACK: '공격 타워 1장은 남겨야 합니다',
  MULLIGAN_UNAVAILABLE: '첫 손패 교체는 처음 한 번만 가능합니다',
  USE_UNDO_INSTEAD: '이번에 지은 건물은 되돌리기로 취소하세요',
  NOTHING_TO_UNDO: '되돌릴 행동이 없습니다',
  INVALID_TARGET: '대상을 다시 선택하세요',
  NO_PATH_CORRUPT: '저장 데이터 오류 — 경로가 없습니다',
};

export type ReasonCode = RejectReason;
export const REJECT_REASONS = Object.keys(REASON_TEXT) as RejectReason[];
export const reasonText = (code: string): string => (REASON_TEXT as Record<string, string>)[code] ?? code;
