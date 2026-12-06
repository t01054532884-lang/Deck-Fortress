// 덱 4더미(뽑기·손패·버림·보류), 드로우, 첫 손패 공격 보장, 준비 시작(보급·드로우 1회).
import type { Content } from '../content/types';
import type { DomainState } from './state';
import { rngInt, shuffleInPlace } from './prng';

export const cardIdOf = (s: DomainState, instanceId: string): string | undefined =>
  s.cards.find((c) => c.instanceId === instanceId)?.cardId;

export const isAttackInstance = (content: Content, s: DomainState, instanceId: string): boolean =>
  content.cards.get(cardIdOf(s, instanceId) ?? '')?.kind === 'tower';

/** 지금 뽑을 수 있는 카드 수(뽑기 + 이전 웨이브 버림). 보류는 섞지 않는다. */
export const drawableCount = (s: DomainState): number => s.zones.draw.length + s.zones.discard.length;

/**
 * 최대 n장 뽑기. 뽑기 더미가 비면 버림 더미만 섞어 새 뽑기 더미로 만든다(보류 제외).
 * 손패 상한을 넘기지 않는다. 실제 뽑은 인스턴스 목록 반환.
 */
export function drawCards(content: Content, s: DomainState, n: number): string[] {
  const drawn: string[] = [];
  const limit = content.balance.deck.handLimit;
  while (drawn.length < n && s.zones.hand.length < limit) {
    if (s.zones.draw.length === 0) {
      if (s.zones.discard.length === 0) break;
      s.zones.draw = shuffleInPlace(s, s.zones.discard);
      s.zones.discard = [];
    }
    const id = s.zones.draw.shift()!;
    s.zones.hand.push(id);
    drawn.push(id);
  }
  return drawn;
}

/** 첫 손패: 공격 타워 1장을 뽑기 더미에서 무작위로 먼저 뽑고, 나머지를 일반 드로우. */
export function drawOpeningHand(content: Content, s: DomainState): string[] {
  const size = content.balance.deck.handSize;
  const drawn: string[] = [];
  if (content.balance.deck.openingAttackGuarantee) {
    const attackIdx = s.zones.draw.map((id, i) => (isAttackInstance(content, s, id) ? i : -1)).filter((i) => i >= 0);
    if (attackIdx.length) {
      const pick = attackIdx[rngInt(s, attackIdx.length)]!;
      const [id] = s.zones.draw.splice(pick, 1);
      s.zones.hand.push(id!);
      drawn.push(id!);
    }
  }
  drawn.push(...drawCards(content, s, size - drawn.length));
  return drawn;
}

export interface PrepStartResult { supplyGained: number; carry: number; income: number; drawn: string[] }

/**
 * 준비 시작: 보급 지급(이월 최대 carryMax, 총 상한 totalCap)과 드로우.
 * preparedWave 플래그로 웨이브당 한 번만 실행한다(재개 시 재지급 금지).
 */
export function prepStart(content: Content, s: DomainState): PrepStartResult | null {
  if (s.preparedWave >= s.wave) return null;
  const wave = content.waves[s.wave - 1];
  if (!wave) throw new Error(`웨이브 ${s.wave} 데이터 없음`);
  const { carryMax, totalCap } = content.balance.economy;
  const before = s.supply;
  const carry = Math.min(carryMax, s.supply);
  s.supply = Math.min(totalCap, carry + wave.supplyIncome);
  const drawn = s.wave === 1 ? drawOpeningHand(content, s) : drawCards(content, s, content.balance.deck.handSize);
  s.redrawUsedThisWave = 0;
  if (s.supplyGainUsedThisWave) s.supplyGainUsedThisWave = 0;
  s.preparedWave = s.wave;
  s.phase = 'prep';
  return { supplyGained: s.supply - before, carry, income: wave.supplyIncome, drawn };
}

/** 새 전투의 초기 상태(웨이브 1 준비 전). 카드 인스턴스는 card-001… 순서, 뽑기 더미는 시드로 섞음. */
export function initialState(content: Content, seed: number, deck: readonly { cardId: string; count: number }[], rngState: number, maxWave = content.waves.length): DomainState {
  const cards = deck.flatMap((e) => Array.from({ length: e.count }, () => e.cardId))
    .map((cardId, i) => ({ instanceId: `card-${String(i + 1).padStart(3, '0')}`, cardId }));
  const s: DomainState = {
    encounterId: content.encounterId,
    seed,
    rng: rngState,
    wave: 1,
    maxWave,
    phase: 'prep',
    preparedWave: 0,
    coreHp: content.balance.core.startHp,
    coreMaxHp: content.balance.core.maxHp,
    supply: 0,
    cards,
    zones: { draw: cards.map((c) => c.instanceId), hand: [], discard: [], pending: [] },
    structures: [],
    entitySeq: 0,
    openingMulliganUsed: false,
    redrawUsedThisWave: 0,
  };
  shuffleInPlace(s, s.zones.draw);
  return s;
}
