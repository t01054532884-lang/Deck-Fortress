// 인접 효과 공통 처리(카드 40종 구성안 0장 6번, 관리자팀 승인 ①⑤).
// - 인접 = 상하좌우 직접 인접(여러 칸 건물은 어느 칸이든 맞닿으면 인접, 같은 건물은 한 번만 센다).
// - 같은 이름(name)의 효과는 겹치지 않고 가장 좋은 값 하나만(피해는 큰 값, 간격은 작은 값).
// - 지원 건물·방벽의 효과는 공격탑만 받는다(지원끼리는 영향 없음).
// 결과는 결정적(entityId·효과 이름 순)이고, 전투 시작 때 한 번 계산해 틱마다 할당하지 않는다.
import type { Content, AdjacentEffect } from '../content/types';
import type { StructureState } from './state';

export interface Buff { name: string; label: string; stat: 'damage' | 'interval'; multiplier: number; sourceEntityId: string }

/** 화면 문구: "피해 +10%" / "공격 간격 ×0.85" */
export const buffText = (b: Pick<Buff, 'stat' | 'multiplier'>): string =>
  b.stat === 'damage' ? `피해 ${b.multiplier >= 1 ? '+' : '−'}${Math.round(Math.abs(b.multiplier - 1) * 100)}%` : `공격 간격 ×${+b.multiplier.toFixed(3)}`;

const NEIGHBORS: readonly [number, number][] = [[1, 0], [0, -1], [0, 1], [-1, 0]];

/** 각 건물의 상하좌우 인접 건물 entityId 목록(자기 제외, 중복 없음, entityId 순). */
export function adjacencyMap(structures: readonly StructureState[]): Map<string, string[]> {
  const at = new Map<string, string>();
  for (const st of structures) for (const [x, y] of st.cells) at.set(`${x},${y}`, st.entityId);
  const out = new Map<string, string[]>();
  for (const st of structures) {
    const set = new Set<string>();
    for (const [x, y] of st.cells) {
      for (const [dx, dy] of NEIGHBORS) {
        const id = at.get(`${x + dx},${y + dy}`);
        if (id && id !== st.entityId) set.add(id);
      }
    }
    out.set(st.entityId, [...set].sort());
  }
  return out;
}

function effectValue(eff: AdjacentEffect, distinctKinds: number): number | null {
  if (eff.multiplier !== undefined) return eff.multiplier;
  const table = eff.byDistinctTowerKinds;
  if (!table) return null;
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  let best: number | null = null;
  for (const k of keys) if (distinctKinds >= k) best = table[k]!;
  return best;
}

const better = (stat: Buff['stat'], a: number, b: number) => (stat === 'damage' ? a > b : a < b);

/** 공격탑 entityId → 받는 효과(이름당 하나). 효과가 없는 탑은 빈 배열. */
export function computeBuffs(content: Content, structures: readonly StructureState[]): Map<string, Buff[]> {
  const adj = adjacencyMap(structures);
  const byId = new Map(structures.map((s) => [s.entityId, s]));
  const kindOf = (id: string) => content.cards.get(byId.get(id)?.cardId ?? '')?.kind;
  const result = new Map<string, Buff[]>();
  for (const t of structures) {
    const def = content.cards.get(t.cardId);
    if (def?.kind !== 'tower') continue;
    const best = new Map<string, Buff>();
    const offer = (b: Buff) => {
      const cur = best.get(b.name);
      if (!cur || better(b.stat, b.multiplier, cur.multiplier) || (b.multiplier === cur.multiplier && b.sourceEntityId < cur.sourceEntityId)) best.set(b.name, b);
    };
    const neighbors = adj.get(t.entityId) ?? [];
    // 이웃 지원·방벽이 주는 효과
    for (const nId of neighbors) {
      const n = byId.get(nId)!;
      const eff = content.cards.get(n.cardId)?.adjacentEffect;
      if (!eff) continue;
      const towerNeighbors = (adj.get(nId) ?? []).filter((id) => kindOf(id) === 'tower');
      const distinct = new Set(towerNeighbors.map((id) => byId.get(id)!.cardId)).size;
      const v = effectValue(eff, distinct);
      if (v !== null && v !== 1) offer({ name: eff.name, label: eff.label ?? eff.name, stat: eff.stat, multiplier: v, sourceEntityId: nId });
    }
    // 자기 효과(연사탑: 다른 종류 공격탑과 인접)
    const self = def.selfAdjacentEffect;
    if (self && self.condition === 'differentAttackTower' && neighbors.some((id) => kindOf(id) === 'tower' && byId.get(id)!.cardId !== t.cardId)) {
      const v = effectValue(self, 0);
      if (v !== null) offer({ name: self.name, label: self.label ?? self.name, stat: self.stat, multiplier: v, sourceEntityId: t.entityId });
    }
    result.set(t.entityId, [...best.values()].sort((a, b) => a.name.localeCompare(b.name)));
  }
  return result;
}

/** 효과 목록 → 배율(이름이 다르면 곱한다). */
export function buffMultipliers(buffs: readonly Buff[]): { damageMul: number; intervalMul: number } {
  let damageMul = 1;
  let intervalMul = 1;
  for (const b of buffs) {
    if (b.stat === 'damage') damageMul *= b.multiplier;
    else intervalMul *= b.multiplier;
  }
  return { damageMul, intervalMul };
}
