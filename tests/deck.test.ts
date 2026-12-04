import { describe, expect, it } from 'vitest';
import { checkZoneInvariants } from '../src/core/state';
import { drawCards } from '../src/core/deck';
import { arrange, cardOf, cid, content, findInHand, gameFromState, handOf, instancesOf, newGame, play } from './helpers';

const isAttack = (cardId: string) => content.cards.get(cardId)!.kind === 'tower';

describe('첫 손패', () => {
  it('QA-004 여러 seed: 5장 중 공격 타워 ≥1, 인스턴스 중복 없음, 보급 6', () => {
    for (let seed = 0; seed < 300; seed++) {
      const g = newGame(seed);
      const hand = handOf(g);
      expect(hand).toHaveLength(5);
      expect(new Set(hand).size).toBe(5);
      expect(hand.some((id) => isAttack(cardOf(g, id)))).toBe(true);
      expect(checkZoneInvariants(g.debugState())).toEqual([]);
      expect(g.view().supply).toBe(6);
    }
  });

  it('같은 seed면 같은 손패, 다른 seed면 대체로 다름', () => {
    expect(handOf(newGame(42))).toEqual(handOf(newGame(42)));
    const hands = new Set(Array.from({ length: 20 }, (_, i) => handOf(newGame(i)).join()));
    expect(hands.size).toBeGreaterThan(10);
  });

  it('QA-005 유일한 공격 카드를 교체 대상으로 고르면 거절', () => {
    const g = gameFromState((s) => {
      const [arrow] = instancesOf(s, 'C03');
      arrange(s, { hand: [arrow!, ...instancesOf(s, 'C01'), instancesOf(s, 'C07')[0]!] });
    });
    const arrow = findInHand(g, 'C03')!;
    const before = g.debugState();
    const r = g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: [arrow] });
    expect(r).toEqual({ ok: false, reason: 'MULLIGAN_KEEPS_LAST_ATTACK' });
    expect(g.debugState()).toEqual(before);
  });

  it('QA-006 첫 손패 교체는 한 번만, 교체한 카드는 즉시 되받지 않음', () => {
    const g = newGame(7);
    const nonAttack = handOf(g).filter((id) => !isAttack(cardOf(g, id))).slice(0, 2);
    const r = g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: nonAttack });
    expect(r.ok).toBe(true);
    const s = g.debugState();
    expect(s.zones.hand).toHaveLength(5);
    for (const id of nonAttack) {
      expect(s.zones.hand).not.toContain(id);
      expect(s.zones.pending).toContain(id);
    }
    const again = g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: [s.zones.hand[0]!] });
    expect(again).toEqual({ ok: false, reason: 'MULLIGAN_UNAVAILABLE' });
  });

  it('교체는 최대 2장', () => {
    const g = newGame(3);
    const r = g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: handOf(g).slice(0, 3) });
    expect(r).toEqual({ ok: false, reason: 'INVALID_TARGET' });
  });
});

describe('드로우·재정비', () => {
  it('QA-007 뽑기0·버림2·보류3에서 5장 요청 → 이전 버림 2장만, 보류는 섞지 않음', () => {
    const s = newGame(1).debugState();
    const ids = s.cards.map((c) => c.instanceId);
    s.zones = { hand: [], draw: [], discard: ids.slice(0, 2), pending: ids.slice(2) };
    const drawn = drawCards(content, s, 5);
    expect([...drawn].sort()).toEqual(ids.slice(0, 2));
    expect(s.zones.pending).toEqual(ids.slice(2));
    expect(s.zones.discard).toEqual([]);
  });

  it('QA-008 재정비: 비용1, 재정비+대상 보류, 2장 뽑기, 웨이브당 1회', () => {
    const g = gameFromState((s) => {
      arrange(s, { hand: [instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!, instancesOf(s, 'C03')[0]!] });
    });
    const redraw = findInHand(g, 'C08')!;
    const target = findInHand(g, 'C01')!;
    const r = play(g, redraw, undefined, { targetCardInstanceId: target });
    expect(r.ok).toBe(true);
    const s = g.debugState();
    expect(s.supply).toBe(5);
    expect(s.zones.pending).toEqual([redraw, target]);
    expect(s.zones.hand).toHaveLength(3);
    expect(s.redrawUsedThisWave).toBe(1);
    expect(g.view().hand.every((h) => h.cardId !== 'C08')).toBe(true);
  });

  it('재정비 대상이 자신·없음·손패 밖이면 거절', () => {
    const g = gameFromState((s) => arrange(s, { hand: [instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!] }));
    const redraw = findInHand(g, 'C08')!;
    expect(play(g, redraw)).toEqual({ ok: false, reason: 'INVALID_TARGET' });
    expect(play(g, redraw, undefined, { targetCardInstanceId: redraw })).toEqual({ ok: false, reason: 'INVALID_TARGET' });
    expect(play(g, redraw, undefined, { targetCardInstanceId: 'card-999' })).toEqual({ ok: false, reason: 'INVALID_TARGET' });
  });

  it('재정비 웨이브당 1회', () => {
    const g = gameFromState((s) => {
      arrange(s, { hand: [instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!] });
      s.redrawUsedThisWave = 1;
    });
    expect(g.view().hand.find((h) => h.cardId === 'C08')).toMatchObject({ playable: false, reason: 'REDRAW_USED' });
  });

  it('QA-009 재정비 후 실행 취소: 손패 순서·더미·보급·PRNG·사용 횟수 완전 복구', () => {
    const g = gameFromState((s) => {
      s.openingMulliganUsed = true;
      arrange(s, { hand: [instancesOf(s, 'C03')[0]!, instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!], draw: [], discard: s.cards.map((c) => c.instanceId).filter((id) => !['card-005', 'card-012', 'card-001'].includes(id)) });
    });
    const before = g.debugState();
    const r = play(g, findInHand(g, 'C08')!, undefined, { targetCardInstanceId: findInHand(g, 'C01')! });
    expect(r.ok).toBe(true);
    expect(g.debugState().rng).not.toBe(before.rng); // 버림 섞기로 PRNG 전진
    expect(g.execute({ kind: 'undo', commandId: cid() }).ok).toBe(true);
    expect(g.debugState()).toEqual(before);
  });

  it('QA-010 뽑을 카드 0이면 불가, 1이면 1장만 뽑음', () => {
    const zero = gameFromState((s) => {
      const all = s.cards.map((c) => c.instanceId);
      const hand = [instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!];
      arrange(s, { hand, draw: [], discard: [], pending: all.filter((id) => !hand.includes(id)) });
    });
    expect(zero.view().hand.find((h) => h.cardId === 'C08')).toMatchObject({ playable: false, reason: 'REDRAW_NOTHING_TO_DRAW' });
    expect(play(zero, findInHand(zero, 'C08')!, undefined, { targetCardInstanceId: findInHand(zero, 'C01')! })).toEqual({ ok: false, reason: 'REDRAW_NOTHING_TO_DRAW' });

    const one = gameFromState((s) => {
      const all = s.cards.map((c) => c.instanceId);
      const hand = [instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!];
      const last = instancesOf(s, 'C03')[0]!;
      arrange(s, { hand, draw: [last], discard: [], pending: all.filter((id) => !hand.includes(id) && id !== last) });
    });
    const r = play(one, findInHand(one, 'C08')!, undefined, { targetCardInstanceId: findInHand(one, 'C01')! });
    expect(r.ok && r.events.find((e) => e.type === 'cardsDrawn')).toMatchObject({ instanceIds: ['card-005'], requested: 2 });
  });
});
