// 버프(인접 효과·범위 주기 효과) 공통 처리 — 카드 40종 구성안 0장 6번, M2 명세 §9.1.
// - 인접 = 상하좌우 직접 인접(여러 칸 건물은 어느 칸이든 맞닿으면 인접, 같은 건물은 한 번만 센다).
// - 같은 이름(name)+같은 수치(stat)는 겹치지 않고 가장 좋은 값 하나(피해·사거리는 큰 값, 간격은 작은 값).
// - 다른 이름은 곱한다(사거리는 더한다). 다 곱한 뒤 상한: 피해 ×최대, 간격 ×최소, 사거리 +최대(balance-config buffCaps).
// - 효과는 공격탑만 받는다(지원끼리는 영향 없음). 공격탑도 효과를 줄 수 있다(감시 초소, 자기 자신 제외).
// 정적 버프는 전투 시작 때 한 번 계산(틱마다 할당 없음). L04 주기 효과·C11 과부하는 쏠 때 상태만 본다(combat.ts).
import type { Content, AdjacentEffect, PulseEffect } from '../content/types';
import type { StructureState } from './state';

export interface Buff {
  name: string;
  label: string;
  stat: 'damage' | 'interval' | 'range';
  /** damage·interval 배율(range는 1) */
  multiplier: number;
  /** range: 더하는 칸 */
  add?: number;
  sourceEntityId: string;
}

/** 화면 문구: "피해 +10%" / "공격 간격 ×0.85" / "사거리 +0.5" */
export const buffText = (b: Pick<Buff, 'stat' | 'multiplier' | 'add'>): string =>
  b.stat === 'range' ? `사거리 +${+(b.add ?? 0).toFixed(2)}`
    : b.stat === 'damage' ? `피해 ${b.multiplier >= 1 ? '+' : '−'}${Math.round(Math.abs(b.multiplier - 1) * 100)}%`
      : `공격 간격 ×${+b.multiplier.toFixed(3)}`;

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
  if (eff.stat === 'range') return eff.add ?? null;
  if (eff.multiplier !== undefined) return eff.multiplier;
  const table = eff.byDistinctTowerKinds;
  if (!table) return null;
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  let best: number | null = null;
  for (const k of keys) if (distinctKinds >= k) best = table[k]!;
  return best;
}

const score = (b: Buff) => (b.stat === 'range' ? b.add ?? 0 : b.multiplier);
const better = (stat: Buff['stat'], a: number, b: number) => (stat === 'interval' ? a < b : a > b);

const mkBuff = (eff: AdjacentEffect, v: number, src: string): Buff =>
  eff.stat === 'range'
    ? { name: eff.name, label: eff.label ?? eff.name, stat: 'range', multiplier: 1, add: v, sourceEntityId: src }
    : { name: eff.name, label: eff.label ?? eff.name, stat: eff.stat, multiplier: v, sourceEntityId: src };

/** 공격탑 entityId → 받는 정적 효과(이름·수치당 하나). 효과가 없는 탑은 빈 배열. */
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
      const key = `${b.name}|${b.stat}`;
      const cur = best.get(key);
      if (!cur || better(b.stat, score(b), score(cur)) || (score(b) === score(cur) && b.sourceEntityId < cur.sourceEntityId)) best.set(key, b);
    };
    const neighbors = adj.get(t.entityId) ?? [];
    // 이웃(지원·방벽·공격탑)이 주는 효과
    for (const nId of neighbors) {
      const eff = content.cards.get(byId.get(nId)!.cardId)?.adjacentEffect;
      if (!eff) continue;
      if (eff.targetCardIds && !eff.targetCardIds.includes(t.cardId)) continue;
      const towerNeighbors = (adj.get(nId) ?? []).filter((id) => kindOf(id) === 'tower');
      const distinct = new Set(towerNeighbors.map((id) => byId.get(id)!.cardId)).size;
      const v = effectValue(eff, distinct);
      if (v !== null && (eff.stat === 'range' ? v !== 0 : v !== 1)) offer(mkBuff(eff, v, nId));
    }
    // 자기 조건 효과(연사탑: 다른 종류 공격탑과 인접 / 장궁탑·성벽 포대: 인접 방벽 수)
    for (const self of def.selfAdjacentEffects) {
      const ok = self.condition === 'differentAttackTower'
        ? neighbors.some((id) => kindOf(id) === 'tower' && byId.get(id)!.cardId !== t.cardId)
        : self.condition === 'adjacentWalls'
          ? neighbors.filter((id) => kindOf(id) === 'construction').length >= (self.minCount ?? 1)
          : false;
      if (!ok) continue;
      const v = effectValue(self, 0);
      if (v !== null) offer(mkBuff(self, v, t.entityId));
    }
    result.set(t.entityId, [...best.values()].sort((a, b) => a.name.localeCompare(b.name) || a.stat.localeCompare(b.stat)));
  }
  return result;
}

export interface BuffTotals {
  /** 상한 적용 전 피해 배율(시간 버프를 더 곱한 뒤 상한을 걸 때 씀) */
  rawDamageMul: number;
  damageMul: number;
  intervalMul: number;
  rangeAdd: number;
}

/** 효과 목록 → 배율(이름이 다르면 곱하고 사거리는 더함) + 상한. caps를 생략하면 상한 없음. */
export function buffMultipliers(buffs: readonly Buff[], caps?: Content['balance']['buffCaps']): BuffTotals {
  let damageMul = 1;
  let intervalMul = 1;
  let rangeAdd = 0;
  for (const b of buffs) {
    if (b.stat === 'damage') damageMul *= b.multiplier;
    else if (b.stat === 'interval') intervalMul *= b.multiplier;
    else rangeAdd += b.add ?? 0;
  }
  return {
    rawDamageMul: damageMul,
    damageMul: caps ? Math.min(caps.damageMultiplierMax, damageMul) : damageMul,
    intervalMul: caps ? Math.max(caps.intervalMultiplierMin, intervalMul) : intervalMul,
    rangeAdd: caps ? Math.min(caps.rangeAddMax, rangeAdd) : rangeAdd,
  };
}

/** 용광로 화상: 공격탑 entityId → 화상 사양(인접 용광로가 여럿이면 entityId 작은 것) */
export function computeBurns(content: Content, structures: readonly StructureState[]): Map<string, NonNullable<AdjacentEffect['burn']> & { sourceEntityId: string }> {
  const adj = adjacencyMap(structures);
  const byId = new Map(structures.map((s) => [s.entityId, s]));
  const out = new Map<string, NonNullable<AdjacentEffect['burn']> & { sourceEntityId: string }>();
  for (const t of structures) {
    if (content.cards.get(t.cardId)?.kind !== 'tower') continue;
    for (const nId of adj.get(t.entityId) ?? []) {
      const burn = content.cards.get(byId.get(nId)!.cardId)?.adjacentEffect?.burn;
      if (burn && burn.targetCardIds.includes(t.cardId) && !out.has(t.entityId)) out.set(t.entityId, { ...burn, sourceEntityId: nId });
    }
  }
  return out;
}

/** L04 주기 효과: 공격탑 entityId → 효과(반경 안 L04가 여럿이면 entityId 작은 것 하나 — 같은 이름 규칙) */
export function computePulses(content: Content, structures: readonly StructureState[]): Map<string, PulseEffect & { sourceEntityId: string }> {
  const out = new Map<string, PulseEffect & { sourceEntityId: string }>();
  const sources = structures.filter((s) => content.cards.get(s.cardId)?.pulseEffect).sort((a, b) => a.entityId.localeCompare(b.entityId));
  for (const src of sources) {
    const pe = content.cards.get(src.cardId)!.pulseEffect!;
    const [sx, sy] = src.cells[0]!;
    for (const t of structures) {
      if (content.cards.get(t.cardId)?.kind !== 'tower' || out.has(t.entityId)) continue;
      const [tx, ty] = t.cells[0]!;
      if (Math.hypot(tx - sx, ty - sy) <= pe.radius + 1e-9) out.set(t.entityId, { ...pe, sourceEntityId: src.entityId });
    }
  }
  return out;
}
