// 준비 단계 명령의 검증·적용(기획서 8장, 16장 카드 사용 트랜잭션, 규칙 확정안 R-04·05·06·12).
// 모든 함수는 "초안(draft)" 상태를 바꾼다. 실패하면 호출자가 초안을 버리므로 원본은 그대로다.
// 카드 효과 분기는 이 파일의 playCard 한 곳에만 둔다(P1 카드도 여기에 추가).
import type { Cell, Command, DomainEvent, Rotation } from './api';
import type { CardDef, Content } from '../content/types';
import type { DomainState } from './state';
import { cardIdOf, drawableCount, drawCards, isAttackInstance } from './deck';
import { checkPlacement } from './placement';
import type { ReasonCode } from './reasons';

export type Applied = { ok: true; events: DomainEvent[] } | { ok: false; reason: ReasonCode; blockedSpawn?: number[] };
const fail = (reason: ReasonCode): Applied => ({ ok: false, reason });

const kindCount = (content: Content, s: DomainState, kind: string): number =>
  s.structures.filter((st) => content.cards.get(st.cardId)?.kind === kind).length;
/** 설치형(칸을 차지하는) 카드 */
export const isPlaceable = (kind: string | undefined): boolean => kind === 'construction' || kind === 'tower' || kind === 'support' || kind === 'trap';
const ENTITY_PREFIX: Record<string, string> = { tower: 'tower', construction: 'wall', support: 'support', trap: 'trap' };

const towerCount = (content: Content, s: DomainState): number =>
  s.structures.filter((st) => content.cards.get(st.cardId)?.kind === 'tower').length;

/** R-06: 재정비를 지금 쓰면 뽑게 될 장수 = min(draw, 뽑기+버림, 손패상한 − (손패 − 2)). */
export function redrawDrawCount(content: Content, s: DomainState, draw: number): number {
  return Math.max(0, Math.min(draw, drawableCount(s), content.balance.deck.handLimit - (s.zones.hand.length - 2)));
}

/** 대상과 무관한 사용 가능 여부(손패 표시용). R-12 순서대로 첫 사유 하나. */
export function cardUsability(content: Content, s: DomainState, instanceId: string, opts: { ignoreTowerCap?: boolean } = {}): ReasonCode | null {
  if (s.phase !== 'prep') return 'NOT_PREP';
  if (!s.zones.hand.includes(instanceId)) return 'CARD_NOT_IN_HAND';
  const def = content.cards.get(cardIdOf(s, instanceId) ?? '');
  if (!def || !content.usableCardIds.has(def.id)) return 'CARD_UNAVAILABLE';
  if (def.kind === 'tactic' && (!def.tactic || def.tactic.kind === 'unsupported')) return 'CARD_UNAVAILABLE';
  if (s.supply < def.cost) return 'NO_SUPPLY';
  if (!opts.ignoreTowerCap && def.kind === 'tower' && towerCount(content, s) >= content.balance.construction.attackTowerCap) return 'TOWER_CAP';
  if (!opts.ignoreTowerCap && def.kind === 'support' && kindCount(content, s, 'support') >= content.balance.construction.supportCap) return 'SUPPORT_CAP';
  if (def.tactic?.kind === 'repair' && s.coreHp >= s.coreMaxHp) return 'CORE_FULL_HP';
  if (def.tactic?.kind === 'overload') {
    // 이번 웨이브에 아직 과부하를 안 받은 내 공격탑이 있어야 함
    const used = new Set((s.overloads ?? []).filter((o) => o.wave === s.wave).map((o) => o.entityId));
    if (!s.structures.some((st) => content.cards.get(st.cardId)?.kind === 'tower' && !used.has(st.entityId))) return 'NO_TARGET_TOWER';
  }
  if (def.tactic?.kind === 'coreModify' && (s.coreModifications ?? 0) >= def.tactic.perCombatLimit) return 'LIMIT_REACHED';
  if (def.tactic?.kind === 'supply' && (s.supplyGainUsedThisWave ?? 0) >= def.tactic.perWave) return 'LIMIT_REACHED';
  if (def.tactic?.kind === 'redraw') {
    if (s.redrawUsedThisWave >= content.balance.deck.redrawUsesPerWave) return 'REDRAW_USED';
    if (s.zones.hand.length < 2) return 'REDRAW_NO_OTHER_CARD';
    if (redrawDrawCount(content, s, def.tactic.draw) === 0) return 'REDRAW_NOTHING_TO_DRAW';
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
  // 건물 카드는 칸 사유(OUT_OF_BOUNDS…BLOCKS_PATH)가 TOWER_CAP보다 앞선다(R-12 순서)
  const blocked = cardUsability(content, s, cmd.cardInstanceId, { ignoreTowerCap: true });
  if (blocked) return fail(blocked);
  const def = content.cards.get(cardIdOf(s, cmd.cardInstanceId)!)!;
  const events: DomainEvent[] = [];

  if (isPlaceable(def.kind)) {
    if (!cmd.cell || !Array.isArray(cmd.cell)) return fail('INVALID_TARGET');
    const check = checkPlacement(content, s, def, cmd.cell, cmd.rotation ?? 0);
    if (!check.ok) return check.blockedSpawn ? { ok: false, reason: check.reason, blockedSpawn: check.blockedSpawn } : fail(check.reason);
    if (def.kind === 'tower' && towerCount(content, s) >= content.balance.construction.attackTowerCap) return fail('TOWER_CAP');
    if (def.kind === 'support' && kindCount(content, s, 'support') >= content.balance.construction.supportCap) return fail('SUPPORT_CAP');
    consumeCard(s, cmd.cardInstanceId, def);
    const entityId = `${ENTITY_PREFIX[def.kind] ?? 'wall'}-${String(++s.entitySeq).padStart(3, '0')}`;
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
  } else if (def.tactic?.kind === 'overload') {
    // C11: 내 공격탑, 같은 탑 웨이브당 1회. 효과는 이번 웨이브 전투 시작부터(combat.ts)
    const st = s.structures.find((x) => x.entityId === cmd.targetEntityId);
    if (!st || content.cards.get(st.cardId)?.kind !== 'tower' || (s.overloads ?? []).some((o) => o.entityId === st.entityId && o.wave === s.wave)) return fail('INVALID_TARGET');
    consumeCard(s, cmd.cardInstanceId, def);
    (s.overloads ??= []).push({ entityId: st.entityId, wave: s.wave, damageMultiplier: def.tactic.damageMultiplier, durationTicks: def.tactic.durationTicks });
    events.push({ type: 'overloadSet', entityId: st.entityId, wave: s.wave });
  } else if (def.tactic?.kind === 'coreModify') {
    consumeCard(s, cmd.cardInstanceId, def);
    s.coreMaxHp += def.tactic.maxHpAdd;
    s.coreHp = Math.min(s.coreMaxHp, s.coreHp + def.tactic.hpAdd);
    s.coreModifications = (s.coreModifications ?? 0) + 1;
    events.push({ type: 'coreModified', coreHp: s.coreHp, coreMaxHp: s.coreMaxHp, count: s.coreModifications });
  } else if (def.tactic?.kind === 'supply') {
    consumeCard(s, cmd.cardInstanceId, def);
    s.supply = Math.min(content.balance.economy.totalCap, s.supply + def.tactic.amount);
    s.supplyGainUsedThisWave = (s.supplyGainUsedThisWave ?? 0) + 1;
    events.push({ type: 'supplyGained', amount: def.tactic.amount, supply: s.supply });
  } else if (def.tactic?.kind === 'redraw') {
    const target = cmd.targetCardInstanceId;
    if (!target || target === cmd.cardInstanceId || !s.zones.hand.includes(target)) return fail('INVALID_TARGET');
    consumeCard(s, cmd.cardInstanceId, def);
    s.zones.hand.splice(s.zones.hand.indexOf(target), 1);
    s.zones.pending.push(target);
    s.redrawUsedThisWave++;
    const drawn = drawCards(content, s, def.tactic.draw);
    events.push({ type: 'cardsDrawn', instanceIds: drawn, requested: def.tactic.draw, reason: 'redraw' });
  } else {
    return fail('CARD_UNAVAILABLE');
  }
  events.unshift({ type: 'cardPlayed', cardInstanceId: cmd.cardInstanceId, cardId: def.id, cost: def.cost, supply: s.supply });
  return { ok: true, events };
}

/** R-05: placedWave < currentWave 건물만 철거. floor(최초 비용 × 비율) 환급, 카드 미반환, 상한 totalCap. */
export function demolish(content: Content, s: DomainState, cmd: Extract<Command, { kind: 'demolish' }>): Applied {
  const idx = s.structures.findIndex((st) => st.entityId === cmd.entityId);
  if (idx < 0) return fail('INVALID_TARGET');
  const st = s.structures[idx]!;
  if (st.placedWave >= s.wave) return fail('USE_UNDO_INSTEAD');
  const refund = Math.floor(st.originalBuildCost * content.balance.economy.demolitionRefundRatio);
  const before = s.supply;
  s.supply = Math.min(content.balance.economy.totalCap, s.supply + refund);
  s.structures.splice(idx, 1);
  return { ok: true, events: [{ type: 'structureDemolished', entityId: st.entityId, cardId: st.cardId, refund: s.supply - before, supply: s.supply }] };
}

/** 첫 손패 교체를 지금 할 수 있는지(R-04: 웨이브 1, 다른 명령 전, 1회). */
export const mulliganAvailable = (s: DomainState): boolean => s.phase === 'prep' && s.wave === 1 && !s.openingMulliganUsed;

/**
 * R-04 첫 손패 무료 교체: 1~limit장, 교체 후 남는 손패에 공격 타워 ≥1. 고른 카드는 보류로 → 같은 수만큼 일반 뽑기.
 * 실행 취소 대상이 아니다(호출자가 undo 기록에 넣지 않음).
 */
export function mulligan(content: Content, s: DomainState, cmd: Extract<Command, { kind: 'mulligan' }>): Applied {
  const rules = content.balance.deck;
  if (!mulliganAvailable(s)) return fail('MULLIGAN_UNAVAILABLE');
  const ids = cmd.cardInstanceIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > rules.openingMulliganLimit) return fail('INVALID_TARGET');
  if (new Set(ids).size !== ids.length || !ids.every((id) => s.zones.hand.includes(id))) return fail('INVALID_TARGET');
  if (rules.keepOpeningLastAttack && s.zones.hand.some((id) => isAttackInstance(content, s, id)) && !s.zones.hand.some((id) => !ids.includes(id) && isAttackInstance(content, s, id))) {
    return fail('MULLIGAN_KEEPS_LAST_ATTACK');
  }
  for (const id of ids) {
    s.zones.hand.splice(s.zones.hand.indexOf(id), 1);
    s.zones.pending.push(id);
  }
  s.openingMulliganUsed = true;
  const drawn = drawCards(content, s, ids.length);
  return { ok: true, events: [{ type: 'mulliganed', returned: [...ids], instanceIds: drawn }, { type: 'cardsDrawn', instanceIds: drawn, requested: ids.length, reason: 'mulligan' }] };
}
