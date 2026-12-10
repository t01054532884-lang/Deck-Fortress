// VIS-08 공격 연출용 코어 확인(규칙 변경 없음): 화염 발사 이벤트 수, 감속 상태 view, 누출 이벤트 필드.
import { describe, expect, it } from 'vitest';
import { createCombat, stepTick, type EnemyRt } from '../src/sim/combat';
import type { DomainEvent } from '../src/core/api';
import type { StructureState } from '../src/core/state';
import { DeckFortressGame } from '../src/core/game';
import { makeSave } from '../src/core/save';
import { content, newGame } from './helpers';

const tower = (cardId: string, cell: [number, number], n = 1): StructureState => ({ entityId: `tower-00${n}`, cardId, anchor: cell, rotation: 0, cells: [cell], level: 1, originalBuildCost: content.cards.get(cardId)!.cost, placedWave: 1 });
const enemy = (spawnId: number, cell: [number, number], over: Partial<EnemyRt> = {}): EnemyRt => {
  const d = content.enemies.get('E01')!;
  return { spawnId, enemyId: 'E01', hp: 1e6, maxHp: 1e6, speed: 0, armor: 0, leak: d.leak, slowMultiplier: 1, cell, next: [cell[0] + 1, cell[1]], progress: 0, slowAmount: 0, slowUntilTick: 0, spawnIndex: 0, ...over };
};

describe('VIS-08 ① 화염탑: 한 번 발사 = towerFired 1번, 맞은 적마다 enemyHit', () => {
  it('부채꼴 안 여러 적 → 그 틱에 towerFired 1, 맞은 적마다 enemyHit(entityId 같음·damageType fire), 반대편 적은 안 맞음', () => {
    const s = newGame(1).debugState();
    s.structures = [tower('C04', [5, 2])];
    s.coreHp = 1000; s.phase = 'combat';
    const cs = createCombat(content, s);
    cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
    cs.enemies.push(enemy(1, [5, 3]), enemy(2, [6, 3]), enemy(3, [4, 3]), enemy(4, [5, 0])); // 4번은 반대쪽(부채꼴 밖)
    const ev: DomainEvent[] = [];
    for (let i = 0; i < 40 && !ev.some((e) => e.type === 'towerFired'); i++) stepTick(content, s, cs, ev);
    const fired = ev.filter((e) => e.type === 'towerFired');
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ entityId: 'tower-001', cardId: 'C04', targetSpawnId: expect.any(Number), x: expect.any(Number), y: expect.any(Number) });
    const hits = ev.filter((e) => e.type === 'enemyHit');
    const ids = hits.map((h) => h.spawnId);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(4);
    expect(ids).toContain(fired[0]!.targetSpawnId);
    expect(hits.every((h) => h.entityId === 'tower-001' && h.damageType === 'fire')).toBe(true);
    // 순서: towerFired가 같은 발사의 enemyHit보다 먼저
    expect(ev.indexOf(fired[0]!)).toBeLessThan(ev.indexOf(hits[0]!));
  });
});

describe('VIS-08 ② 감속(서리) 상태: view.enemies[].slow', () => {
  it('맞으면 slow {amount 0.3, secondsLeft ≤ 2.5}, 시간이 줄고 끝나면 slow·slowed 없음', () => {
    const s = newGame(1).debugState();
    s.structures = [tower('C06', [2, 2])];
    s.openingMulliganUsed = true;
    const g = DeckFortressGame.restore(content, makeSave(content, 'PrepCheckpoint', s, [], []));
    g.execute({ kind: 'startCombat', commandId: 's' });
    const C06 = content.cards.get('C06')!.tower!;
    let seen: { amount: number; secondsLeft: number } | undefined;
    let id = -1;
    for (let i = 0; i < 2000 && !seen; i++) {
      g.advanceTicks(1);
      const e = g.view().enemies.find((x) => x.slow);
      if (e) { seen = e.slow; id = e.spawnId; expect(e.slowed).toBe(true); }
    }
    expect(seen).toBeDefined();
    expect(seen!.amount).toBeCloseTo(C06.slow! * content.enemies.get(g.view().enemies.find((x) => x.spawnId === id)!.enemyId)!.slowMultiplier, 9);
    expect(seen!.secondsLeft).toBeGreaterThan(0);
    expect(seen!.secondsLeft).toBeLessThanOrEqual(C06.slowSeconds! + 1e-9);
    g.advanceTicks(2);
    const later = g.view().enemies.find((x) => x.spawnId === id);
    if (later?.slow) expect(later.slow.secondsLeft).toBeLessThan(seen!.secondsLeft + 1e-9); // 다시 맞으면 갱신될 수 있음
    // 감속 아닌 적은 slow 필드 없음
    for (const e of g.view().enemies) expect(!!e.slow).toBe(e.slowed);
  });
  it('보스 감속량은 절반(slowMultiplier 반영)', () => {
    const s = newGame(1).debugState();
    s.structures = [tower('C06', [5, 2])];
    s.coreHp = 1000; s.phase = 'combat';
    const cs = createCombat(content, s);
    cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
    cs.enemies.push(enemy(1, [5, 3], { slowMultiplier: 0.5 }));
    const ev: DomainEvent[] = [];
    for (let i = 0; i < 40 && cs.enemies[0]!.slowAmount === 0; i++) stepTick(content, s, cs, ev);
    expect(cs.enemies[0]!.slowAmount).toBeCloseTo(content.cards.get('C06')!.tower!.slow! * 0.5, 9);
  });
});

describe('VIS-08 ③ 누출 이벤트', () => {
  it('enemyLeaked {spawnId, enemyId, leak, tick} 뒤 같은 틱에 coreDamaged {amount = 그 틱 leak 합, coreHp}', () => {
    const g = newGame(2); // 탑 없음 → 모두 누출
    g.execute({ kind: 'startCombat', commandId: 's' });
    const ev: DomainEvent[] = [];
    for (let i = 0; i < 20_000 && g.view().phase === 'combat'; i++) ev.push(...g.advanceTicks(1));
    const leaks = ev.filter((e) => e.type === 'enemyLeaked');
    expect(leaks.length).toBeGreaterThan(0);
    for (const l of leaks) expect(Object.keys(l).sort()).toEqual(['enemyId', 'leak', 'spawnId', 'tick', 'type']);
    // 입구 번호는 enemySpawned.spawn(입구 2개 맵)에서 spawnId로 찾는다
    const spawned = new Set(ev.filter((e) => e.type === 'enemySpawned').map((e) => e.spawnId));
    for (const l of leaks) expect(spawned.has(l.spawnId)).toBe(true);
    const core = ev.filter((e) => e.type === 'coreDamaged');
    const byTick = new Map<number, number>();
    for (const l of leaks) byTick.set(Number(l.tick), (byTick.get(Number(l.tick)) ?? 0) + Number(l.leak));
    expect(core.reduce((a, c) => a + Number(c.amount), 0)).toBe([...byTick.values()].reduce((a, b) => a + b, 0));
    expect(core).toHaveLength(byTick.size);
  });
});
