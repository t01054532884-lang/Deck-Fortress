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
