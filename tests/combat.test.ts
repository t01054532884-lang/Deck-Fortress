import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent } from '../src/core/api';
import { createCombat, enemyPos, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import type { DomainState, StructureState } from '../src/core/state';
import { content, newGame } from './helpers';

const tower = (n: number, cardId: string, cell: Cell): StructureState => ({
  entityId: `tower-${n}`, cardId, anchor: cell, rotation: 0, cells: [cell], level: 1, originalBuildCost: content.cards.get(cardId)!.cost, placedWave: 1,
});

function arena(towers: StructureState[], coreHp = 20): { s: DomainState; cs: CombatState } {
  const s = newGame(1).debugState();
  s.structures = towers;
  s.coreHp = coreHp;
  s.phase = 'combat';
  const cs = createCombat(content, s);
  cs.schedule = [];
  return { s, cs };
}

function enemy(cs: CombatState, spawnId: number, enemyId: string, cell: Cell, next: Cell, progress = 0, over: Partial<EnemyRt> = {}): EnemyRt {
  const d = content.enemies.get(enemyId)!;
  const e: EnemyRt = {
    spawnId, enemyId, hp: d.hp, maxHp: d.hp, speed: d.speed, armor: d.armor, leak: d.leak, slowMultiplier: d.slowMultiplier,
    cell, next, progress, slowAmount: 0, slowUntilTick: 0, ...over,
  };
  cs.enemies.push(e);
  return e;
}

const step = (s: DomainState, cs: CombatState) => {
  const ev: DomainEvent[] = [];
  stepTick(content, s, cs, ev);
  return ev;
};
const of = (ev: DomainEvent[], type: string) => ev.filter((e) => e.type === type);

describe('피해 판정', () => {
  it('QA-022 화살 8 vs 방어 3 → HP 5 감소', () => {
    const { s, cs } = arena([tower(1, 'C03', [4, 2])]);
    const e = enemy(cs, 1, 'E03', [4, 3], [5, 3]);
    const ev = step(s, cs);
    expect(of(ev, 'enemyHit')[0]).toMatchObject({ amount: 5, damageType: 'physical' });
    expect(e.hp).toBe(content.enemies.get('E03')!.hp - 5);
  });

  it('QA-023 화염 3 vs 방어 3 → HP 3 감소(방어 미적용)', () => {
    const { s, cs } = arena([tower(1, 'C04', [4, 2])]);
    const e = enemy(cs, 1, 'E03', [4, 3], [5, 3]);
    step(s, cs);
    expect(e.hp).toBe(content.enemies.get('E03')!.hp - 3);
  });

  it('물리 최소 피해 1', () => {
    const { s, cs } = arena([tower(1, 'C03', [4, 2])]);
    const e = enemy(cs, 1, 'E03', [4, 3], [5, 3], 0, { armor: 20 });
    step(s, cs);
    expect(e.hp).toBe(content.enemies.get('E03')!.hp - 1);
  });

  it('화염 부채꼴: 목표 방향 70° 안만 적중, 반대편 적은 제외', () => {
    const { s, cs } = arena([tower(1, 'C04', [5, 3])]);
    const a = enemy(cs, 1, 'E01', [6, 3], [7, 3], 0, { speed: 0 }); // 목표(오른쪽)
    const b = enemy(cs, 2, 'E01', [7, 3], [8, 3], 0, { speed: 0 }); // 같은 방향
    const c = enemy(cs, 3, 'E01', [4, 3], [3, 3], 0, { speed: 0 }); // 반대편(잔여 거리 더 김)
    step(s, cs);
    expect([a.hp, b.hp, c.hp]).toEqual([29, 29, 32]);
  });

  const FROST = content.cards.get('C06')!.tower!;
  it('QA-024 서리탑 2기 → 감속이 2배로 중첩되지 않음(데이터 감속값 1번만)', () => {
    const { s, cs } = arena([tower(1, 'C06', [4, 2]), tower(2, 'C06', [4, 4])]);
    const e = enemy(cs, 1, 'E03', [4, 3], [5, 3], 0, { hp: 10000, maxHp: 10000 });
    const before = enemyPos(e)[0];
    const ev = step(s, cs);
    expect(of(ev, 'enemyHit')).toHaveLength(2);
    expect(e.slowAmount).toBeCloseTo(FROST.slow!, 12);
    expect(enemyPos(e)[0] - before).toBeCloseTo((0.65 * (1 - FROST.slow!)) / 20, 12);
    // 재적중 간격(interval) < 지속시간이라 계속 같은 감속 유지
    for (let i = 0; i < 60; i++) step(s, cs);
    expect(e.slowAmount).toBeCloseTo(FROST.slow!, 12);
  });

  it('감속 만료: 서리탑이 없어지면 slowTicks 뒤 해제', () => {
    const { s, cs } = arena([tower(1, 'C06', [1, 2])]);
    const e = enemy(cs, 1, 'E01', [1, 3], [2, 3], 0, { speed: 0 });
    step(s, cs);
    expect(e.slowAmount).toBe(FROST.slow);
    cs.towers = [];
    for (let i = 0; i < FROST.slowTicks! - 1; i++) step(s, cs);
    expect(e.slowAmount).toBe(FROST.slow);
    step(s, cs);
    expect(e.slowAmount).toBe(0);
  });

  it('QA-025 박격: 발사 지점 고정, 0.4초 뒤 판정 — 이동한 적은 빗나감', () => {
    const { s, cs } = arena([tower(1, 'C05', [5, 1])]);
    const runner = enemy(cs, 1, 'E02', [5, 3], [6, 3]); // 1.8칸/초 → 0.4초에 0.72칸 이동… 반경 1.2 안
    runner.speed = 6; // 0.4초에 2.4칸 이동 → 반경 1.2 밖
    const sitter = enemy(cs, 2, 'E01', [5, 4], [5, 3], 0.5, { speed: 0 }); // (5,3.5): 착탄점에서 0.5칸
    const ev = step(s, cs);
    expect(of(ev, 'towerFired')[0]).toMatchObject({ targetSpawnId: 1, x: 5, y: 3 });
    expect(of(ev, 'enemyHit')).toHaveLength(0);
    const hits: DomainEvent[] = [];
    for (let i = 0; i < content.cards.get('C05')!.tower!.impactDelayTicks!; i++) hits.push(...step(s, cs));
    expect(of(hits, 'shellImpact')).toHaveLength(1);
    expect(of(hits, 'enemyHit').map((h) => h.spawnId)).toEqual([2]);
    expect(sitter.hp).toBe(32 - content.cards.get('C05')!.tower!.damage);
    expect(runner.hp).toBe(content.enemies.get('E02')!.hp);
  });

  it('QA-026 사거리 경계 ≤ 판정', () => {
    const at = (y: number) => {
      const { s, cs } = arena([tower(1, 'C03', [2, 0])]);
      enemy(cs, 1, 'E01', [2, 3], [2, 4], y - 3, { speed: 0 });
      return of(step(s, cs), 'towerFired').length;
    };
    expect(at(3.5)).toBe(1);
    expect(at(3.55)).toBe(0);
  });

  it('QA-026 잔여 경로 최소 우선, 동률이면 작은 spawnId', () => {
    const { s, cs } = arena([tower(1, 'C03', [5, 2])]);
    enemy(cs, 5, 'E01', [5, 3], [6, 3], 0.2, { speed: 0 });
    enemy(cs, 3, 'E01', [5, 3], [6, 3], 0.2, { speed: 0 });
    enemy(cs, 1, 'E01', [4, 3], [5, 3], 0.2, { speed: 0 }); // 더 뒤(잔여 길다)
    expect(of(step(s, cs), 'towerFired')[0]).toMatchObject({ targetSpawnId: 3 });
  });

  it('목표 없으면 쿨다운 축적 없음: 적이 들어오는 첫 틱에 즉시 1회만 발사', () => {
    const { s, cs } = arena([tower(1, 'C03', [9, 1])]);
    cs.schedule = [{ tick: 100000, enemyId: 'E01' }]; // 빈 전장 승리 판정 방지
    for (let i = 0; i < 40; i++) step(s, cs);
    enemy(cs, 1, 'E01', [9, 3], [10, 3], 0, { speed: 0 });
    const ev = step(s, cs);
    expect(of(ev, 'towerFired')).toHaveLength(1);
    const next: DomainEvent[] = [];
    for (let i = 0; i < 14; i++) next.push(...step(s, cs));
    expect(of(next, 'towerFired')).toHaveLength(0);
    expect(of(step(s, cs), 'towerFired')).toHaveLength(1); // 15틱 = 0.75초
  });
});

describe('틱 순서·승패', () => {
  it('QA-028 기지 도달 틱에 처치되면 사망만(누출 없음)', () => {
    const { s, cs } = arena([tower(1, 'C03', [10, 2])]);
    enemy(cs, 1, 'E01', [10, 3], [11, 3], 0.99, { hp: 8 });
    const ev = step(s, cs);
    expect(of(ev, 'enemyKilled')).toHaveLength(1);
    expect(of(ev, 'enemyLeaked')).toHaveLength(0);
    expect(s.coreHp).toBe(20);
  });

  it('QA-028 살아남으면 누출만(누출 피해 = leak)', () => {
    const { s, cs } = arena([]);
    enemy(cs, 1, 'E03', [10, 3], [11, 3], 0.99);
    const ev = step(s, cs);
    expect(of(ev, 'enemyLeaked')).toHaveLength(1);
    expect(s.coreHp).toBe(18);
  });

  it('QA-029 기지 0과 마지막 적 처치가 같은 틱 → 패배 우선', () => {
    const { s, cs } = arena([tower(1, 'C03', [2, 2])], 1);
    enemy(cs, 1, 'E01', [2, 3], [3, 3], 0, { hp: 8, speed: 0 }); // 처치됨
    enemy(cs, 2, 'E01', [10, 3], [11, 3], 0.99); // 누출 → 기지 0
    step(s, cs);
    expect(cs.enemies).toHaveLength(0);
    expect(s.coreHp).toBe(0);
    expect(cs.outcome).toBe('defeat');
  });

  it('스폰 예정표: 첫 스폰 1초, 그룹 안 간격, 그룹 사이 1.5초(앞 그룹 마지막 스폰 기준)', async () => {
    const { buildSchedule } = await import('../src/sim/combat');
    const w1 = content.waves[0]!.groups[0]!;
    expect(buildSchedule(content, 1).map((x) => x.tick)).toEqual(Array.from({ length: w1.count }, (_, i) => 20 + i * w1.intervalTicks));
    const w4 = buildSchedule(content, 4);
    const [g1, g2] = content.waves[3]!.groups;
    const lastHeavy = 20 + (g1!.count - 1) * g1!.intervalTicks;
    expect(w4.slice(0, g1!.count + 1).map((x) => [x.tick, x.enemyId])).toEqual([
      ...Array.from({ length: g1!.count }, (_, i) => [20 + i * g1!.intervalTicks, g1!.enemyId]), [lastHeavy + 30, g2!.enemyId],
    ]);
  });
});
