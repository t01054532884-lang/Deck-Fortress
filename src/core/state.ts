// 직렬화 가능한 도메인 상태(준비 스냅샷·실행 취소 단위). 런타임 전투 상태는 sim에 따로 둔다.
import type { Cell, Phase, Rotation } from './api';

export interface CardInstance { instanceId: string; cardId: string }

export interface Zones {
  draw: string[]; // [0]이 맨 위
  hand: string[];
  discard: string[];
  pending: string[]; // 이번 웨이브 보류
}

export interface StructureState {
  entityId: string;
  cardId: string;
  anchor: Cell;
  rotation: Rotation;
  cells: Cell[];
  level: number;
  originalBuildCost: number;
  placedWave: number;
}

/** 결과 화면용 누적 통계(전투 중에만 바뀜 → 준비 단계 실행 취소와 무관, 전투 시작 체크포인트와 함께 복원). */
export interface RunStats {
  leaksPerWave: number[];
  kills: number;
  towers: Record<string, { cardId: string; damage: number; slowAssist: number }>;
}

export const emptyStats = (): RunStats => ({ leaksPerWave: [], kills: 0, towers: {} });

export interface DomainState {
  encounterId: string;
  seed: number;
  rng: number;
  wave: number; // 1부터
  maxWave: number; // R-14: 이 웨이브 승리 시 encounterWon
  phase: Phase;
  preparedWave: number; // 보급·드로우를 마친 웨이브(중복 지급 방지)
  coreHp: number;
  coreMaxHp: number;
  supply: number;
  cards: CardInstance[];
  zones: Zones;
  structures: StructureState[];
  entitySeq: number;
  openingMulliganUsed: boolean;
  redrawUsedThisWave: number; // 이번 웨이브 재정비 사용 횟수
  /** 시작 덱 id(편집 덱이면 없음) */
  deckId?: string;
  /** 결과 요약용(없으면 빈 통계로 본다) */
  stats?: RunStats;
  /** C11 과부하 예약: 그 웨이브 전투 첫 durationTicks 동안 피해 × */
  overloads?: { entityId: string; wave: number; damageMultiplier: number; durationTicks: number }[];
  /** C12 방어 개조 사용 횟수(한 전투 = 이 게임 전체) */
  coreModifications?: number;
  /** N06 비상 보급 이번 웨이브 사용 횟수 */
  supplyGainUsedThisWave?: number;
  /** M2 1-E6: 이 게임에 걸린 강화 단계(카드 ID → 1~3). 체크포인트에 같이 저장, 복원 때 같은 수치 */
  enhance?: Record<string, number>;
}

export const cloneState = (s: DomainState): DomainState => JSON.parse(JSON.stringify(s)) as DomainState;

/** 카드 인스턴스가 정확히 한 더미에만 있는지 검사. 문제 목록 반환(빈 배열 = 정상). */
export function checkZoneInvariants(s: DomainState): string[] {
  const problems: string[] = [];
  const where = new Map<string, string>();
  for (const zone of ['draw', 'hand', 'discard', 'pending'] as const) {
    for (const id of s.zones[zone]) {
      const prev = where.get(id);
      if (prev) problems.push(`${id}: ${prev}와 ${zone}에 동시에 있음`);
      where.set(id, zone);
    }
  }
  for (const c of s.cards) if (!where.has(c.instanceId)) problems.push(`${c.instanceId}: 어느 더미에도 없음`);
  const known = new Set(s.cards.map((c) => c.instanceId));
  for (const id of where.keys()) if (!known.has(id)) problems.push(`${id}: 알 수 없는 인스턴스`);
  return problems;
}
