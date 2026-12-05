// 기획팀 P0 규칙 확정안(docs/plan/P0-규칙-확정안.md) R-01~R-16 회귀 테스트
import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent, SaveData } from '../src/core/api';
import { gameFactory, prototypeGameFactory, REJECT_REASONS, REASON_TEXT } from '../src/core';
import { loadContent, RAW_DEFAULT_CONTENT, checkDeck } from '../src/content';
import { createCombat, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import type { DomainState, StructureState } from '../src/core/state';
import { arrange, cid, content, findInHand, gameFromState, instancesOf, newGame, play } from './helpers';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('콘텐츠(데이터 필드·덱 B·R-03·R-08)', () => {
  it('cards.json의 impactDelay/heal/draw 필드를 쓰고 기본값 경고가 없다', () => {
    expect(content.warnings.filter((w) => w.includes('필드 없음'))).toEqual([]);
    expect(content.cards.get('C07')!.tactic).toEqual({ kind: 'repair', heal: 4 });
    expect(content.cards.get('C08')!.tactic).toEqual({ kind: 'redraw', draw: 2 });
    expect(content.cards.get('C05')!.tower!.impactDelayTicks).toBe(8);
  });

  it('데이터 값을 바꾸면 그 값을 쓴다(수리 6)', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    (raw.cards as { id: string; heal?: number }[]).find((c) => c.id === 'C07')!.heal = 6;
    expect(loadContent(raw).cards.get('C07')!.tactic).toEqual({ kind: 'repair', heal: 6 });
  });

  it('밀집형 덱(starter-dense)도 로드되고 출발 규칙 통과, 그 덱으로 시작 가능', () => {
    const dense = content.starterDecks.get('starter-dense')!;
    expect(dense.cards.reduce((n, e) => n + e.count, 0)).toBe(12);
    const r = checkDeck(content, dense.cards);
    expect(r.canDepart).toBe(true);
    expect(r.summary.byKind).toMatchObject({ tower: 7, construction: 4, tactic: 1 });
    const g = gameFactory.newGameWithDeck(3, 'starter-dense');
    expect(g.view().hand).toHaveLength(5);
  });

  it('R-08 틱으로 나눠떨어지지 않는 시간 값은 로드 오류', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    (raw.cards as { id: string; interval?: number }[]).find((c) => c.id === 'C03')!.interval = 0.73;
    expect(() => loadContent(raw)).toThrow(/C03: interval.*나눠떨어지지 않음/);
  });

  it('R-08 모든 시간 값이 정수 틱으로 변환된다', () => {
    expect(content.cards.get('C03')!.tower!.intervalTicks).toBe(15);
    expect(content.cards.get('C06')!.tower!.slowTicks).toBe(Math.round(content.cards.get('C06')!.tower!.slowSeconds! * 20));
    expect(content.balance.combat.firstSpawnDelayTicks).toBe(20);
    for (const w of content.waves) for (const g of w.groups) expect(g.intervalTicks).toBe(Math.round(g.interval * 20));
    expect(content.cards.get('C05')!.tower!.intervalTicks).toBe(Math.round(content.cards.get('C05')!.tower!.interval * 20));
    expect(content.waves.every((w) => w.groupGapTicks === 30)).toBe(true);
  });

  it('R-03 waves.supplyIncome이 balance 공식과 다르면 로드 오류', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    (raw.waves as { supplyIncome: number }[])[3]!.supplyIncome = 8;
    expect(() => loadContent(raw)).toThrow(/waves 4: supplyIncome 8 ≠ 공식 값 7/);
  });
});

describe('R-04 첫 손패 교체', () => {
  it('공격 타워 2장을 모두 고르면 거절(교체 후 공격 ≥1)', () => {
    const g = gameFromState((s) => {
      const [a, b] = instancesOf(s, 'C03');
      arrange(s, { hand: [a!, b!, ...instancesOf(s, 'C01')] });
    });
    const [a, b] = instancesOf(g.debugState(), 'C03');
    expect(g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: [a!, b!] })).toEqual({ ok: false, reason: 'MULLIGAN_KEEPS_LAST_ATTACK' });
    expect(g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: [a!] }).ok).toBe(true);
  });

  it('다른 명령을 하면 교체 불가, 실행 취소해도 되살아나지 않음', () => {
    const g = gameFromState((s) => arrange(s, { hand: [instancesOf(s, 'C03')[0]!, ...instancesOf(s, 'C01')] }));
    expect(play(g, findInHand(g, 'C01')!, [5, 5]).ok).toBe(true);
    const target = findInHand(g, 'C01')!;
    expect(g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: [target] })).toEqual({ ok: false, reason: 'MULLIGAN_UNAVAILABLE' });
    g.execute({ kind: 'undo', commandId: cid() });
    expect(g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: [target] })).toEqual({ ok: false, reason: 'MULLIGAN_UNAVAILABLE' });
  });

  it('교체는 실행 취소 대상이 아니다', () => {
    const g = newGame(11);
    const nonAttack = g.view().hand.filter((h) => content.cards.get(h.cardId)!.kind !== 'tower').map((h) => h.instanceId);
    expect(g.execute({ kind: 'mulligan', commandId: cid(), cardInstanceIds: nonAttack.slice(0, 1) }).ok).toBe(true);
    expect(g.view().canUndo).toBe(false);
    expect(g.execute({ kind: 'undo', commandId: cid() })).toEqual({ ok: false, reason: 'NOTHING_TO_UNDO' });
  });
});

describe('R-06 재정비 drawCount', () => {
  const mk = (drawable: number) =>
    gameFromState((s) => {
      const all = s.cards.map((c) => c.instanceId);
      const hand = [instancesOf(s, 'C08')[0]!, instancesOf(s, 'C01')[0]!];
      const rest = all.filter((id) => !hand.includes(id));
      arrange(s, { hand, draw: rest.slice(0, drawable), discard: [], pending: rest.slice(drawable) });
    });
  it.each([[0, 0, false], [1, 1, true], [5, 2, true]])('뽑을 수 있는 카드 %i장 → drawCount %i', (drawable, expected, playable) => {
    const h = mk(drawable).view().hand.find((x) => x.cardId === 'C08')!;
    expect(h.drawCount).toBe(expected);
    expect(h.playable).toBe(playable);
  });
  it('재정비가 아닌 카드에는 drawCount가 없다', () => {
    expect(mk(3).view().hand.find((x) => x.cardId === 'C01')!.drawCount).toBeUndefined();
  });
});

describe('R-12 거절 사유 코드', () => {
  it('표의 코드 전부 + 한국어 문구', () => {
    for (const c of ['NOT_PREP', 'DUPLICATE_COMMAND', 'CARD_NOT_IN_HAND', 'NO_SUPPLY', 'OUT_OF_BOUNDS', 'ON_SPAWN', 'ON_CORE', 'OCCUPIED', 'BLOCKS_PATH', 'TOWER_CAP', 'CORE_FULL_HP', 'REDRAW_USED', 'REDRAW_NO_OTHER_CARD', 'REDRAW_NOTHING_TO_DRAW', 'MULLIGAN_KEEPS_LAST_ATTACK', 'MULLIGAN_UNAVAILABLE', 'USE_UNDO_INSTEAD', 'NOTHING_TO_UNDO', 'INVALID_TARGET', 'NO_PATH_CORRUPT']) {
      expect(REJECT_REASONS).toContain(c);
    }
    expect(REASON_TEXT.BLOCKS_PATH).toBe('적의 길을 완전히 막을 수 없습니다');
  });

  it('겹치면 위쪽 하나: NO_SUPPLY > ON_SPAWN, OUT_OF_BOUNDS > TOWER_CAP, NOT_PREP > DUPLICATE', () => {
    const poor = gameFromState((s) => { arrange(s, { hand: [instancesOf(s, 'C03')[0]!] }); s.supply = 0; });
    expect(play(poor, findInHand(poor, 'C03')!, [0, 3])).toEqual({ ok: false, reason: 'NO_SUPPLY' });
    const capped = gameFromState((s) => {
      arrange(s, { hand: [instancesOf(s, 'C03')[0]!] });
      s.openingMulliganUsed = true;
      for (let i = 0; i < 20; i++) s.structures.push({ entityId: `tower-${900 + i}`, cardId: 'C03', anchor: [i % 10 + 1, i < 10 ? 0 : 7], rotation: 0, cells: [[i % 10 + 1, i < 10 ? 0 : 7]], level: 1, originalBuildCost: 2, placedWave: 1 });
    });
    const arrow = findInHand(capped, 'C03')!;
    expect(play(capped, arrow, [20, 20])).toEqual({ ok: false, reason: 'OUT_OF_BOUNDS' });
    expect(play(capped, arrow, [5, 5])).toEqual({ ok: false, reason: 'TOWER_CAP' });
    expect(capped.view().hand[0]).toMatchObject({ playable: false, reason: 'TOWER_CAP' });
    const g = newGame(1);
    g.execute({ kind: 'startCombat', commandId: 'same' });
    expect(g.execute({ kind: 'startCombat', commandId: 'same' })).toEqual({ ok: false, reason: 'NOT_PREP' });
  });
});

// ── 시뮬레이션 규칙 ──
const tower = (n: number, cardId: string, cell: Cell): StructureState => ({
  entityId: `tower-${String(n).padStart(3, '0')}`, cardId, anchor: cell, rotation: 0, cells: [cell], level: 1, originalBuildCost: 2, placedWave: 1,
});
function arena(towers: StructureState[]): { s: DomainState; cs: CombatState } {
  const s = newGame(1).debugState();
  s.structures = towers;
  s.phase = 'combat';
  const cs = createCombat(content, s);
  cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
  return { s, cs };
}
function enemyAt(cs: CombatState, spawnId: number, x: number, y: number, over: Partial<EnemyRt> = {}): EnemyRt {
  const e: EnemyRt = { spawnId, enemyId: 'E01', hp: 32, maxHp: 32, speed: 0, armor: 0, leak: 1, slowMultiplier: 1, cell: [x, y], next: [x + 1, y], progress: 0, slowAmount: 0, slowUntilTick: 0, ...over };
  cs.enemies.push(e);
  return e;
}
const step = (s: DomainState, cs: CombatState) => { const ev: DomainEvent[] = []; stepTick(content, s, cs, ev); return ev; };

describe('R-01 화염 부채꼴', () => {
  const HALF = content.cards.get('C04')!.tower!.coneDegrees! / 2;
  const RANGE = content.cards.get('C04')!.tower!.range;
  it('각도 차 = 부채꼴 절반(경계)은 적중, 그 밖은 제외', () => {
    const { s, cs } = arena([tower(1, 'C04', [5, 3])]);
    // 목표: 오른쪽 (6,3) — 잔여 거리 가장 짧게 만들기 위해 진행률 부여
    const target = enemyAt(cs, 1, 6, 3, { progress: 0.5 });
    const ang = (deg: number) => [5 + 1.5 * Math.cos((deg * Math.PI) / 180), 3 + 1.5 * Math.sin((deg * Math.PI) / 180)] as const;
    const pos = (e: EnemyRt, x: number, y: number) => { e.cell = [x, y]; e.next = [x, y]; e.progress = 0; };
    const edge = enemyAt(cs, 2, 0, 0); pos(edge, ...ang(17.5));
    // 목표가 (6.5,3)이므로 방향은 0°. 35° 경계, 36° 바깥
    const at35 = enemyAt(cs, 3, 0, 0); pos(at35, ...ang(HALF));
    const at36 = enemyAt(cs, 4, 0, 0); pos(at36, ...ang(HALF + 1));
    const far = enemyAt(cs, 5, 0, 0); pos(far, 5 + RANGE + 0.01, 3);
    step(s, cs);
    expect(target.hp).toBe(29);
    expect(edge.hp).toBe(29);
    expect(at35.hp).toBe(29);
    expect(at36.hp).toBe(32);
    expect(far.hp).toBe(32); // 거리 2.01
  });
});

describe('R-10 같은 틱 공격 순서', () => {
  it('앞 타워가 처치한 적은 뒤 타워의 타깃에서 제외, 유효 피해는 과잉 제외', () => {
    const { s, cs } = arena([tower(2, 'C03', [5, 2]), tower(1, 'C03', [5, 4])]);
    const front = enemyAt(cs, 1, 6, 3, { hp: 5 });
    const back = enemyAt(cs, 2, 4, 3);
    const ev = step(s, cs);
    const fired = ev.filter((e) => e.type === 'towerFired');
    expect(fired.map((e) => [e.entityId, e.targetSpawnId])).toEqual([['tower-001', 1], ['tower-002', 2]]);
    expect(ev.find((e) => e.type === 'enemyHit' && e.spawnId === 1)).toMatchObject({ amount: 5 });
    expect(front.hp).toBeLessThanOrEqual(0);
    expect(back.hp).toBe(24);
  });
});

describe('R-11 종료 시 포탄 폐기', () => {
  it('마지막 적 처치로 승리하면 대기 포탄이 사라진다', () => {
    const { s, cs } = arena([tower(1, 'C05', [5, 2]), tower(2, 'C03', [5, 4])]);
    cs.schedule = [];
    enemyAt(cs, 1, 5, 3, { hp: 8 });
    step(s, cs);
    expect(cs.outcome).toBe('won');
    expect(cs.shells).toEqual([]);
  });
});

describe('R-08 advance 틱 상한', () => {
  it('한 번에 최대 10틱, 나머지는 다음 호출로 넘어간다', () => {
    const g = newGame(1);
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.advance(1, 2); // 40틱 분량
    expect(g.debugCombat()!.tick).toBe(10);
    g.advance(0, 1);
    expect(g.debugCombat()!.tick).toBe(20);
    g.advance(0, 1); g.advance(0, 1); g.advance(0, 1);
    expect(g.debugCombat()!.tick).toBe(40);
  });
});

describe('R-14·R-15 첫 시제품·저장 플래그', () => {
  it('maxWave=1: 웨이브 1 승리 → encounterWon, 저장 finished=true', () => {
    const g = prototypeGameFactory.newGame(2026);
    expect(g.view().totalWaves).toBe(1);
    for (const h of g.view().hand) {
      if (content.cards.get(h.cardId)!.kind !== 'tower' || !h.playable) continue;
      const cell = ([[3, 2], [5, 4], [7, 2], [9, 4]] as Cell[]).find((c) => g.preview(h.instanceId, c).valid);
      if (cell) play(g, h.instanceId, cell);
    }
    expect((g.snapshot() as unknown as { finished: boolean }).finished).toBe(false);
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.runUntilCombatEnds();
    expect(g.view().phase).toBe('encounterWon');
    const save = g.snapshot() as unknown as { finished: boolean; rng: { algorithm: string } };
    expect(save.finished).toBe(true);
    expect(save.rng.algorithm).toBe('mulberry32');
    const r = prototypeGameFactory.restore(clone(save) as unknown as SaveData);
    expect(r.view().phase).toBe('encounterWon');
  });

  it('저장의 모르는 추가 필드는 무시하고 읽는다', () => {
    const save = clone(gameFactory.newGame(4).snapshot()) as Record<string, unknown>;
    save.futureField = { anything: 1 };
    expect(() => gameFactory.restore(save as SaveData)).not.toThrow();
  });
});

describe('덱 선택·R-05 되돌리기 단계 수', () => {
  it('newGame(seed, deckId): 생략하면 기본 덱, 없는 덱은 오류', () => {
    const dense = gameFactory.newGame(8, 'starter-dense');
    expect(dense.debugState().cards.filter((c) => c.cardId === 'C04')).toHaveLength(2);
    expect(gameFactory.newGame(8).debugState().cards.filter((c) => c.cardId === 'C04')).toHaveLength(1);
    expect(() => gameFactory.newGame(8, 'nope')).toThrow(/없는 덱/);
  });

  it('이번 준비 건물을 없애려면 필요한 실행 취소 횟수', () => {
    const g = gameFromState((s) => {
      arrange(s, { hand: [...instancesOf(s, 'C01'), instancesOf(s, 'C03')[0]!] });
      s.supply = 12;
      s.openingMulliganUsed = true;
      s.structures.push({ entityId: 'tower-900', cardId: 'C03', anchor: [9, 0], rotation: 0, cells: [[9, 0]], level: 1, originalBuildCost: 2, placedWave: 0 });
    });
    play(g, findInHand(g, 'C03')!, [3, 2]);
    play(g, findInHand(g, 'C01')!, [5, 5]);
    play(g, findInHand(g, 'C01')!, [6, 5]);
    const [tw, w1, w2] = g.view().structures.slice(1).map((s) => s.entityId);
    expect([g.undoStepsToRemove(tw!), g.undoStepsToRemove(w1!), g.undoStepsToRemove(w2!)]).toEqual([3, 2, 1]);
    expect(g.undoStepsToRemove('tower-900')).toBeNull();
    for (let i = 0; i < 3; i++) g.execute({ kind: 'undo', commandId: cid() });
    expect(g.view().structures.map((s) => s.entityId)).toEqual(['tower-900']);
  });
});
