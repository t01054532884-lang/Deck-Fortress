// 준비 단계 명령의 검증·적용(기획서 8장, 16장 카드 사용 트랜잭션).
// 모든 함수는 "초안(draft)" 상태를 바꾼다. 실패하면 호출자가 초안을 버리므로 원본은 그대로다.
import type { Cell, Command, DomainEvent, Rotation } from './api';
import type { CardDef, Content } from '../content/types';
import type { DomainState } from './state';
import { cardIdOf, drawableCount, drawCards, isAttackInstance } from './deck';
import { checkPlacement } from './placement';
import type { ReasonCode } from './reasons';

export type Applied = { ok: true; events: DomainEvent[] } | { ok: false; reason: ReasonCode };
const fail = (reason: ReasonCode): Applied => ({ ok: false, reason });

const towerCount = (content: Content, s: DomainState): number =>
  s.structures.filter((st) => content.cards.get(st.cardId)?.kind === 'tower').length;

/** 대상과 무관한 사용 가능 여부(손패 표시용). 대상까지 필요한 검사는 playCard에서. */
export function cardUsability(content: Content, s: DomainState, instanceId: string): ReasonCode | null {
  if (s.phase !== 'prep') return 'not_prep';
  if (!s.zones.hand.includes(instanceId)) return 'card_not_in_hand';
  const def = content.cards.get(cardIdOf(s, instanceId) ?? '');
  if (!def || !content.balance.scope.P0CardIds.includes(def.id)) return 'card_not_in_scope';
  if (s.supply < def.cost) return 'not_enough_supply';
  if (def.kind === 'tower' && towerCount(content, s) >= content.balance.construction.attackTowerCap) return 'tower_cap';
  if (def.kind === 'support') return 'unsupported_card';
  if (def.kind === 'tactic') {
    const t = def.tactic;
    if (!t || t.kind === 'unsupported') return 'unsupported_card';
    if (t.kind === 'repair' && s.coreHp >= s.coreMaxHp) return 'core_full';
    if (t.kind === 'redraw') {
      if (s.redrawUsedThisWave >= content.balance.deck.redrawUsesPerWave) return 'redraw_used';
      if (s.zones.hand.length < 2) return 'redraw_no_other_card';
      if (drawableCount(s) === 0) return 'redraw_nothing_to_draw';
    }
  }
  return null;
}

/** 손패 → 보류, 보급 차감. */
function consumeCard(s: DomainState, instanceId: string, def: CardDef): void {
  s.zones.hand.splice(s.zones.hand.indexOf(instanceId), 1);
  s.zones.pending.push(instanceId);
  s.supply -= def.cost;
}

export function playCard(content: Content, s: DomainState, cmd: Extract<Command, { kind: 'playCard' }>): Applied {
  const blocked = cardUsability(content, s, cmd.cardInstanceId);
  if (blocked) return fail(blocked);
  const def = content.cards.get(cardIdOf(s, cmd.cardInstanceId)!)!;
  const events: DomainEvent[] = [];

  if (def.kind === 'construction' || def.kind === 'tower') {
    if (!cmd.cell) return fail('cell_required');
    const check = checkPlacement(content, s, def, cmd.cell, cmd.rotation ?? 0);
    if (!check.ok) return fail(check.reason);
    consumeCard(s, cmd.cardInstanceId, def);
    const entityId = `${def.kind === 'tower' ? 'tower' : 'wall'}-${String(++s.entitySeq).padStart(3, '0')}`;
    s.structures.push({
      entityId, cardId: def.id, anchor: [cmd.cell[0], cmd.cell[1]] as Cell, rotation: check.rotation as Rotation,
      cells: check.cells, level: 1, originalBuildCost: def.cost, placedWave: s.wave,
    });
    events.push({ type: 'structurePlaced', entityId, cardId: def.id, cells: check.cells, path: check.path });
  } else if (def.tactic?.kind === 'repair') {
    consumeCard(s, cmd.cardInstanceId, def);
    const before = s.coreHp;
    s.coreHp = Math.min(s.coreMaxHp, s.coreHp + def.tactic.heal);
    events.push({ type: 'coreRepaired', amount: s.coreHp - before, coreHp: s.coreHp });
  } else if (def.tactic?.kind === 'redraw') {
    const target = cmd.targetCardInstanceId;
    if (!target) return fail('redraw_target_required');
    if (target === cmd.cardInstanceId || !s.zones.hand.includes(target)) return fail('redraw_target_invalid');
    consumeCard(s, cmd.cardInstanceId, def);
    s.zones.hand.splice(s.zones.hand.indexOf(target), 1);
    s.zones.pending.push(target);
    s.redrawUsedThisWave++;
    const drawn = drawCards(content, s, def.tactic.draw);
    events.push({ type: 'cardsDrawn', instanceIds: drawn, requested: def.tactic.draw, reason: 'redraw' });
  } else {
    return fail('unsupported_card');
  }
  events.unshift({ type: 'cardPlayed', cardInstanceId: cmd.cardInstanceId, cardId: def.id, cost: def.cost, supply: s.supply });
  return { ok: true, events };
}

/** 이전 웨이브 건물 철거: floor(최초 비용 × 비율) 환급, 카드 미반환, 상한 totalCap. */
export function demolish(content: Content, s: DomainState, cmd: Extract<Command, { kind: 'demolish' }>): Applied {
  const idx = s.structures.findIndex((st) => st.entityId === cmd.entityId);
  if (idx < 0) return fail('structure_not_found');
  const st = s.structures[idx]!;
  if (st.placedWave >= s.wave) return fail('demolish_use_undo');
  const refund = Math.floor(st.originalBuildCost * content.balance.economy.demolitionRefundRatio);
  const before = s.supply;
  s.supply = Math.min(content.balance.economy.totalCap, s.supply + refund);
  s.structures.splice(idx, 1);
  return { ok: true, events: [{ type: 'structureDemolished', entityId: st.entityId, cardId: st.cardId, refund: s.supply - before, supply: s.supply }] };
}

/** 첫 준비 무료 교체: 1~limit장, 1회. 마지막 공격 타워는 고를 수 없음. 고른 카드는 보류로 → 같은 수만큼 뽑기. */
export function mulligan(content: Content, s: DomainState, cmd: Extract<Command, { kind: 'mulligan' }>): Applied {
  const rules = content.balance.deck;
  if (s.wave !== 1 || s.openingMulliganUsed) return fail('mulligan_not_available');
  const ids = cmd.cardInstanceIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > rules.openingMulliganLimit) return fail('mulligan_count');
  if (new Set(ids).size !== ids.length || !ids.every((id) => s.zones.hand.includes(id))) return fail('mulligan_card_invalid');
  if (rules.keepOpeningLastAttack) {
    const attacks = s.zones.hand.filter((id) => isAttackInstance(content, s, id));
    if (attacks.length > 0 && attacks.every((id) => ids.includes(id))) return fail('mulligan_keep_attack');
  }
  for (const id of ids) {
    s.zones.hand.splice(s.zones.hand.indexOf(id), 1);
    s.zones.pending.push(id);
  }
  s.openingMulliganUsed = true;
  const drawn = drawCards(content, s, ids.length);
  return { ok: true, events: [{ type: 'mulliganed', returned: [...ids], instanceIds: drawn }, { type: 'cardsDrawn', instanceIds: drawn, requested: ids.length, reason: 'mulligan' }] };
}
