// 1차 플레이테스트 세트 새 카드 8종(N01·N04·N08·C09·R01·R03·R04·H02) 규칙 테스트
import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent, Rotation } from '../src/core/api';
import { computeBuffs } from '../src/core/adjacency';
import { createCombat, effectiveTowerStats, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import { checkDeck } from '../src/content';
import { gameFactory } from '../src/core';
import type { DomainState, StructureState } from '../src/core/state';
import { arrange, cid, content, findInHand, gameFromState, instancesOf, newGame, play } from './helpers';

let seq = 0;
const st = (cardId: string, cell: Cell, rotation: Rotation = 0): StructureState => {
  const def = content.cards.get(cardId)!;
  const prefix = { tower: 'tower', construction: 'wall', support: 'support', trap: 'trap', tactic: 'x' }[def.kind];
  return { entityId: `${prefix}-${String(++seq).padStart(3, '0')}`, cardId, anchor: cell, rotation, cells: [cell], level: 1, originalBuildCost: def.cost, placedWave: 1 };
};
const tower = (structures: StructureState[], cardId: string) => {
  const s = structures.find((x) => x.cardId === cardId)!;
  return effectiveTowerStats(content.cards.get(cardId)!.tower!, computeBuffs(content, structures).get(s.entityId) ?? []);
};

function arena(structures: StructureState[]): { s: DomainState; cs: CombatState } {
  const s = newGame(1).debugState();
  s.structures = structures;
  s.coreHp = 1000;
  s.phase = 'combat';
  const cs = createCombat(content, s);
  cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
  return { s, cs };
}
function enemyAt(cs: CombatState, spawnId: number, enemyId: string, x: number, y: number, over: Partial<EnemyRt> = {}): EnemyRt {
  const d = content.enemies.get(enemyId)!;
  const e: EnemyRt = { spawnId, enemyId, hp: d.hp, maxHp: d.hp, speed: 0, armor: d.armor, leak: d.leak, slowMultiplier: 1, cell: [x, y], next: [x + 1, y], progress: 0, slowAmount: 0, slowUntilTick: 0, ...over };
  cs.enemies.push(e);
  return e;
}
const step = (s: DomainState, cs: CombatState) => { const ev: DomainEvent[] = []; stepTick(content, s, cs, ev); return ev; };

describe('데이터·덱', () => {
  it('새 카드 8종이 사용 가능, prototype-004', () => {
    for (const id of ['N01', 'N04', 'N08', 'C09', 'R01', 'R03', 'R04', 'H02']) expect(content.usableCardIds.has(id)).toBe(true);
    expect(content.contentVersion).toBe('prototype-004');
    expect(content.cards.get('R04')!.kind).toBe('trap');
    expect(content.cards.get('R01')!.directional).toBe(true);
  });
  it('테스트 덱 3종: 12장, 출발 규칙 통과, newGame(seed, deckId)로 시작', () => {
    for (const id of ['starter-test-maze', 'starter-test-slow', 'starter-test-link']) {
      const d = content.starterDecks.get(id)!;
      expect(d.cards.reduce((a, e) => a + e.count, 0)).toBe(12);
      expect(checkDeck(content, d.cards).canDepart).toBe(true);
      const g = gameFactory.newGame(3, id);
      expect(g.summary().deck.deckId).toBe(id);
    }
  });
  it('기존 시작 덱 2종은 그대로(새 카드 없음)', () => {
    for (const id of ['starter-default', 'starter-dense']) for (const e of content.starterDecks.get(id)!.cards) expect(content.balance.scope.P0CardIds).toContain(e.cardId);
  });
});

describe('① 인접 효과 공통 처리', () => {
  it('발전기: 인접 공격탑 간격 ×0.85(틱 반올림), 지원끼리는 영향 없음', () => {
    const s = [st('C03', [4, 2]), st('C09', [5, 2]), st('N08', [6, 2])];
    expect(tower(s, 'C03').intervalTicks).toBe(Math.round(15 * 0.85));
    expect(computeBuffs(content, s).has(s[1]!.entityId)).toBe(false); // 지원은 효과를 받지 않음
  });
  it('같은 이름(동력) 효과는 겹치지 않고 큰 쪽만: 발전기 0.85 + 동력 기둥 0.93 → 0.85', () => {
    const s = [st('C03', [4, 2]), st('C09', [5, 2]), st('N08', [3, 2])];
    const b = computeBuffs(content, s).get(s[0]!.entityId)!;
    expect(b).toEqual([{ name: 'power', label: '동력', stat: 'interval', multiplier: 0.85, sourceEntityId: s[1]!.entityId }]);
    const two = [st('C03', [4, 2]), st('C09', [5, 2]), st('C09', [3, 2])];
    expect(tower(two, 'C03').intervalTicks).toBe(13);
    const pillarOnly = [st('C03', [4, 2]), st('N08', [5, 2])];
    expect(tower(pillarOnly, 'C03').intervalTicks).toBe(Math.round(15 * 0.93));
  });
  it('보강 성벽: 인접 공격탑 피해 +10%, 대각선은 인접 아님', () => {
    expect(tower([st('C03', [4, 2]), st('N01', [4, 3])], 'C03').damage).toBeCloseTo(8.8, 9);
    expect(tower([st('C03', [4, 2]), st('N01', [5, 3])], 'C03').damage).toBe(8);
  });
  it('이름이 다른 효과는 곱한다: 보강 성벽 + 발전기', () => {
    const t = tower([st('C03', [4, 2]), st('N01', [4, 3]), st('C09', [5, 2])], 'C03');
    expect([t.damage, t.intervalTicks]).toEqual([8 * 1.1, 13]);
  });
  it('연사탑: 다른 종류 공격탑과 인접하면 간격 ×0.9, 같은 연사탑끼리는 없음', () => {
    expect(tower([st('N04', [4, 2]), st('C03', [5, 2])], 'N04').intervalTicks).toBe(Math.round(7 * 0.9));
    expect(tower([st('N04', [4, 2]), st('N04', [5, 2])], 'N04').intervalTicks).toBe(7);
    expect(tower([st('N04', [4, 2]), st('C01', [5, 2])], 'N04').intervalTicks).toBe(7);
  });
});

describe('⑤ 공명로', () => {
  const around = (ids: string[]) => {
    const cells: Cell[] = [[6, 3], [4, 3], [5, 2], [5, 4]];
    return [st('H02', [5, 3]), ...ids.map((id, i) => st(id, cells[i]!))];
  };
  it('인접 공격탑 종류 수 1/2/3/4 → 피해 ×1/1.1/1.2/1.3', () => {
    expect(tower(around(['C03', 'C03']), 'C03').damage).toBe(8);
    expect(tower(around(['C03', 'C06']), 'C03').damage).toBeCloseTo(8.8, 9);
    expect(tower(around(['C03', 'C06', 'N04']), 'C03').damage).toBeCloseTo(9.6, 9);
    expect(tower(around(['C03', 'C06', 'N04', 'C04']), 'C03').damage).toBeCloseTo(10.4, 9);
  });
  it('공명로는 방벽·지원은 세지 않음', () => {
    expect(tower(around(['C03', 'C01', 'C09']), 'C03').damage).toBe(8);
  });
});

describe('② 관통탑 직선 공격', () => {
  it('회전 0(오른쪽): 직선 4칸·폭 1칸 안 모든 적, 밖은 제외', () => {
    const { s, cs } = arena([st('R01', [3, 3], 0)]);
    const a = enemyAt(cs, 1, 'E01', 5, 3);
    const b = enemyAt(cs, 2, 'E01', 7, 3);
    const far = enemyAt(cs, 3, 'E01', 8, 3);
    const side = enemyAt(cs, 4, 'E01', 5, 4);
    const back = enemyAt(cs, 5, 'E01', 2, 3);
    step(s, cs);
    expect([a.hp, b.hp, far.hp, side.hp, back.hp]).toEqual([23, 23, 32, 32, 32]);
  });
  it('회전 90(아래)·270(위)은 그 방향만', () => {
    const down = arena([st('R01', [5, 1], 90)]);
    const d1 = enemyAt(down.cs, 1, 'E01', 5, 3);
    const d2 = enemyAt(down.cs, 2, 'E01', 6, 1);
    step(down.s, down.cs);
    expect([d1.hp, d2.hp]).toEqual([23, 32]);
    const up = arena([st('R01', [5, 6], 270)]);
    const u1 = enemyAt(up.cs, 1, 'E03', 5, 3);
    step(up.s, up.cs);
    expect(u1.hp).toBe(content.enemies.get('E03')!.hp - (9 - 3)); // 물리라 방어 적용
  });
  it('설치 때 회전 값이 방향으로 저장된다', () => {
    const g = gameFromState((s) => { arrange(s, { hand: [instancesOf(s, 'C01')[0]!] }); s.cards.push({ instanceId: 'card-900', cardId: 'R01' }); s.zones.hand.push('card-900'); s.supply = 12; });
    expect(play(g, 'card-900', [4, 1], { rotation: 90 }).ok).toBe(true);
    expect(g.debugState().structures[0]!.rotation).toBe(90);
  });
});

describe('③ 독(방어 무시 지속 피해, 갱신형)', () => {
  it('1초마다 2씩 4초 = 8, 중갑 방어 무시', () => {
    const { s, cs } = arena([st('R03', [4, 2])]);
    const e = enemyAt(cs, 1, 'E03', 4, 3);
    const hp0 = e.hp;
    cs.towers[0]!.cooldownTicks = 0;
    step(s, cs); // 독 걸림
    cs.towers = []; // 재적중 없이 지켜보기
    const hits: number[] = [];
    for (let i = 0; i < 120; i++) for (const ev of step(s, cs)) if (ev.type === 'enemyHit') hits.push(Number(ev.amount));
    expect(hits).toEqual([2, 2, 2, 2]);
    expect(e.hp).toBe(hp0 - 8);
  });
  it('다시 맞으면 시간만 갱신, 피해는 겹치지 않음', () => {
    const { s, cs } = arena([st('R03', [4, 2])]);
    const e = enemyAt(cs, 1, 'E01', 4, 3, { hp: 1000, maxHp: 1000 });
    const per = new Map<number, number>();
    for (let i = 1; i <= 200; i++) for (const ev of step(s, cs)) if (ev.type === 'enemyHit' && ev.damageType === 'poison') per.set(i, Number(ev.amount));
    // 1.5초마다 재적중해도 독 피해는 1초에 2를 넘지 않음
    for (let i = 1; i <= 200; i++) expect([...per].filter(([t]) => t > i - 20 && t <= i).reduce((a, [, v]) => a + v, 0)).toBeLessThanOrEqual(2);
    expect(e.hp).toBeLessThan(1000);
  });
  it('독이 없는 적을 먼저 노린다', () => {
    const { s, cs } = arena([st('R03', [4, 2])]);
    const front = enemyAt(cs, 1, 'E01', 4, 3, { progress: 0.5 });
    const back = enemyAt(cs, 2, 'E01', 3, 3);
    const ev1 = step(s, cs).find((e) => e.type === 'poisonApplied')!;
    expect(ev1.spawnId).toBe(front.spawnId);
    for (let i = 0; i < 29; i++) step(s, cs);
    const ev2 = step(s, cs).find((e) => e.type === 'poisonApplied')!;
    expect(ev2.spawnId).toBe(back.spawnId);
  });
});

describe('④ 덫(통행 가능한 건물)', () => {
  const trapGame = () => gameFromState((s) => {
    arrange(s, { hand: [instancesOf(s, 'C01')[0]!, instancesOf(s, 'C03')[0]!] });
    s.cards.push({ instanceId: 'card-901', cardId: 'R04' });
    s.zones.hand.push('card-901');
    s.supply = 12;
    s.openingMulliganUsed = true;
  });
  it('경로 위에 놓아도 길이 막히거나 바뀌지 않음', () => {
    const g = trapGame();
    const path = g.view().path;
    expect(play(g, 'card-901', [5, 3]).ok).toBe(true);
    expect(g.view().path).toEqual(path);
  });
  it('입구·기지 바로 옆은 거절, 덫 칸에 다른 건물 불가', () => {
    const g = trapGame();
    expect(play(g, 'card-901', [1, 3])).toEqual({ ok: false, reason: 'TRAP_NEAR_SPAWN_CORE' });
    expect(play(g, 'card-901', [10, 3])).toEqual({ ok: false, reason: 'TRAP_NEAR_SPAWN_CORE' });
    expect(play(g, 'card-901', [0, 2])).toEqual({ ok: false, reason: 'TRAP_NEAR_SPAWN_CORE' });
    expect(play(g, 'card-901', [6, 3]).ok).toBe(true);
    expect(play(g, findInHand(g, 'C03')!, [6, 3])).toEqual({ ok: false, reason: 'OCCUPIED' });
  });
  it('덫만으로 막힌 길도 통과: 입구 주변을 방벽+덫으로 둘러도 BLOCKS_PATH 아님', () => {
    const g = gameFromState((s) => {
      s.structures = [st('C01', [0, 2]), st('C01', [0, 4]), st('R04', [2, 3]), st('C01', [1, 2]), st('C01', [1, 4])];
      s.openingMulliganUsed = true;
    });
    expect(g.view().path.length).toBeGreaterThan(0);
  });
  it('밟은 적에게 물리 5(방어 적용), 같은 적에게 1초당 1회', () => {
    const { s, cs } = arena([st('R04', [5, 3])]);
    const e = enemyAt(cs, 1, 'E03', 5, 3);
    const hits: number[] = [];
    for (let i = 1; i <= 41; i++) for (const ev of step(s, cs)) if (ev.type === 'trapTriggered') hits.push(i);
    expect(hits).toEqual([1, 21, 41]);
    expect(e.hp).toBe(content.enemies.get('E03')!.hp - 3 * Math.max(1, 5 - 3));
  });
});

describe('지원 상한·설치', () => {
  it('지원 건물 6기 상한', () => {
    const g = gameFromState((s) => {
      s.structures = Array.from({ length: 6 }, (_, i) => st('N08', [i + 2, 0]));
      s.cards.push({ instanceId: 'card-902', cardId: 'N08' });
      s.zones.hand.push('card-902');
      s.supply = 12;
    });
    expect(g.view().hand.find((h) => h.instanceId === 'card-902')).toMatchObject({ playable: false, reason: 'SUPPORT_CAP' });
  });
  it('테스트 덱으로 웨이브 1 완주', () => {
    for (const id of ['starter-test-maze', 'starter-test-slow', 'starter-test-link']) {
      const g = gameFactory.newGame(5, id);
      g.execute({ kind: 'startCombat', commandId: cid() });
      g.runUntilCombatEnds();
      expect(['prep', 'defeat']).toContain(g.view().phase);
    }
  });
});

describe('뷰 필드(api 추가분)', () => {
  const g0 = () => gameFromState((s) => {
    s.supply = 12;
    s.openingMulliganUsed = true;
    for (const [id, cardId] of [['card-910', 'R01'], ['card-911', 'C09'], ['card-912', 'R04'], ['card-913', 'C03']] as const) {
      s.cards.push({ instanceId: id, cardId });
      s.zones.hand.push(id);
    }
  });
  it('관통탑 미리보기 line, 설치 뒤 rotation', () => {
    const g = g0();
    const p = g.preview('card-910', [2, 1], 90);
    expect(p.line).toEqual([[2, 2], [2, 3], [2, 4], [2, 5]]);
    expect(g.preview('card-910', [10, 1], 0).line).toEqual([[11, 1]]); // 보드 밖은 빼기
    play(g, 'card-910', [2, 1], { rotation: 90 });
    expect(g.view().structures[0]).toMatchObject({ cardId: 'R01', rotation: 90 });
  });
  it('발전기 미리보기 buffTargets, 설치 뒤 탑 buffs', () => {
    const g = g0();
    play(g, 'card-913', [4, 2]);
    const towerId = g.view().structures[0]!.entityId;
    expect(g.preview('card-911', [5, 2]).buffTargets).toEqual([towerId]);
    expect(g.preview('card-911', [8, 1]).buffTargets).toBeUndefined();
    play(g, 'card-911', [5, 2]);
    expect(g.view().structures.find((x) => x.entityId === towerId)!.buffs).toEqual([{ name: 'power', stat: 'interval', multiplier: 0.85, label: '동력', text: '공격 간격 ×0.85' }]);
  });
  it('덫 passable, 독 걸린 적 poisoned', () => {
    const g = g0();
    play(g, 'card-912', [5, 3]);
    expect(g.view().structures[0]).toMatchObject({ cardId: 'R04', passable: true });
    const p = gameFromState((s) => { s.structures = [st('R03', [2, 2])]; });
    p.execute({ kind: 'startCombat', commandId: cid() });
    let seen = false;
    for (let i = 0; i < 400 && !seen && p.view().phase === 'combat'; i++) { p.advanceTicks(1); seen = p.view().enemies.some((e) => e.poisoned); }
    expect(seen).toBe(true);
  });
});

describe('준비 단계 buffs = 전투 값(같은 계산 함수)', () => {
  it('설치·되돌리기·철거마다 buffs가 바로 바뀌고, 전투 시작 때 확정된 수치와 같다', () => {
    const g = gameFromState((s) => {
      s.wave = 2; s.preparedWave = 2; s.supply = 12; s.openingMulliganUsed = true;
      s.structures = [st('C03', [4, 2]), { ...st('C09', [5, 2]), placedWave: 1 }];
      for (const [id, cardId] of [['card-920', 'N01'], ['card-921', 'H02']] as const) { s.cards.push({ instanceId: id, cardId }); s.zones.hand.push(id); }
    });
    const towerId = g.view().structures[0]!.entityId;
    const buffsOf = () => g.view().structures.find((x) => x.entityId === towerId)!.buffs ?? [];
    expect(buffsOf().map((b) => b.name)).toEqual(['power']);
    play(g, 'card-920', [4, 3]); // 보강 성벽
    expect(buffsOf().map((b) => b.name)).toEqual(['power', 'reinforce']);
    g.execute({ kind: 'undo', commandId: cid() });
    expect(buffsOf().map((b) => b.name)).toEqual(['power']);
    const gen = g.view().structures.find((x) => x.cardId === 'C09')!.entityId;
    g.execute({ kind: 'demolish', commandId: cid(), entityId: gen });
    expect(buffsOf()).toEqual([]);
    g.execute({ kind: 'undo', commandId: cid() });
    play(g, 'card-920', [4, 3]);
    const shown = buffsOf();
    // 전투 시작 → 전투 타워 수치가 화면 buffs와 같은 계산 결과
    g.execute({ kind: 'startCombat', commandId: cid() });
    const rt = g.debugCombat()!.towers.find((t) => t.entityId === towerId)!;
    expect(rt.buffs.map(({ name, stat, multiplier }) => ({ name, stat, multiplier }))).toEqual(shown.map(({ name, stat, multiplier }) => ({ name, stat, multiplier })));
    expect(shown.map((b) => b.text)).toEqual(['공격 간격 ×0.85', '피해 +10%']);
    expect(rt.stats.damage).toBeCloseTo(8 * 1.1, 9);
    expect(rt.stats.intervalTicks).toBe(Math.round(15 * 0.85));
  });
});

describe('덱 고르기 화면용 목록', () => {
  it('listStarterDecks: id·이름·설명·카드(이름·비용·종류), 출발 가능, 기본 덱 표시', () => {
    const list = gameFactory.listStarterDecks();
    expect(list.map((d) => d.id)).toEqual(['starter-default', 'starter-dense', 'starter-test-maze', 'starter-test-slow', 'starter-test-link']);
    for (const d of list) {
      expect(d.name.length).toBeGreaterThan(0);
      expect(d.description.length).toBeGreaterThan(0);
      expect(d.total).toBe(12);
      expect(d.canDepart).toBe(true);
      for (const c of d.cards) expect(c).toMatchObject({ name: content.cards.get(c.cardId)!.name, cost: content.cards.get(c.cardId)!.cost, kind: content.cards.get(c.cardId)!.kind });
    }
    expect(list.filter((d) => d.isDefault).map((d) => d.id)).toEqual(['starter-default']);
    const maze = list.find((d) => d.id === 'starter-test-maze')!;
    expect(maze.cards.find((c) => c.cardId === 'R01')).toMatchObject({ name: '관통탑', count: 2, kind: 'tower', rarity: '희귀' });
  });
  it('인접 효과 문구: 보강 "피해 +10%", 공명 3종 "피해 +20%"', () => {
    const g = gameFromState((s) => {
      s.structures = [st('H02', [5, 3]), st('C03', [6, 3]), st('C06', [4, 3]), st('N04', [5, 2]), st('N01', [6, 4])];
    });
    const arrow = g.view().structures.find((x) => x.cardId === 'C03')!;
    expect(arrow.buffs!.map((b) => [b.label, b.text])).toEqual([['보강', '피해 +10%'], ['공명', '피해 +20%']]);
    const rapid = g.view().structures.find((x) => x.cardId === 'N04')!;
    // (5,2) 연사탑은 공명로(지원)하고만 붙어 있어 연계(다른 종류 공격탑 인접)는 없음
    expect(rapid.buffs!.map((b) => [b.label, b.text])).toEqual([['공명', '피해 +20%']]);
  });
});
