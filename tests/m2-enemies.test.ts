// M2 1-C2 분열체(E06/E06s)·1-D2 균열 군주(E07)
import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent } from '../src/core/api';
import { createCombat, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import type { DomainState, StructureState } from '../src/core/state';
import { loadContent, RAW_DEFAULT_CONTENT, type RawContent } from '../src/content';
import { contentForStage } from '../src/core/stage';
import { DeckFortressGame } from '../src/core/game';
import { content, newGame } from './helpers';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let seq = 0;
const tower = (cardId: string, cell: Cell): StructureState => ({ entityId: `tower-${String(++seq).padStart(3, '0')}`, cardId, anchor: cell, rotation: 0, cells: [cell], level: 1, originalBuildCost: 2, placedWave: 1 });
function arena(towers: StructureState[], c = content): { s: DomainState; cs: CombatState } {
  const s = newGame(1).debugState();
  s.structures = towers; s.coreHp = 1000; s.phase = 'combat';
  const cs = createCombat(c, s);
  cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
  return { s, cs };
}
function put(cs: CombatState, enemyId: string, cell: Cell, next: Cell, over: Partial<EnemyRt> = {}, c = content): EnemyRt {
  const d = c.enemies.get(enemyId)!;
  const e: EnemyRt = { spawnId: cs.nextSpawnId++, enemyId, hp: d.hp, maxHp: d.hp, speed: 0, armor: d.armor, leak: d.leak, slowMultiplier: d.slowMultiplier, cell, next, progress: 0, slowAmount: 0, slowUntilTick: 0, spawnIndex: 0, ...over };
  cs.enemies.push(e);
  return e;
}
const step = (s: DomainState, cs: CombatState, c = content) => { const ev: DomainEvent[] = []; stepTick(c, s, cs, ev); return ev; };

describe('1-C2 분열체', () => {
  it('죽으면 그 자리에서 작은 분열체 2마리(0.2초 간격), 작은 것은 다시 안 나뉨', () => {
    const { s, cs } = arena([tower('C03', [5, 2])]);
    put(cs, 'E06', [5, 3], [6, 3], { hp: 5, progress: 0.4 });
    const ev: DomainEvent[] = [];
    for (let i = 0; i < 6; i++) ev.push(...step(s, cs));
    expect(ev.filter((e) => e.type === 'enemySplit')).toHaveLength(1);
    const sp = ev.filter((e) => e.type === 'enemySpawned');
    expect(sp.map((e) => e.enemyId)).toEqual(['E06s', 'E06s']);
    const smalls = cs.enemies.filter((e) => e.enemyId === 'E06s');
    expect(smalls.map((e) => [e.hp, e.speed])).toEqual([[15, 1.4], [15, 1.4]]);
    // 첫 마리는 죽은 다음 틱, 둘째는 4틱(0.2초) 뒤
    const ticks = ev.map((e, i) => ({ e, i })).filter((x) => x.e.type === 'enemySpawned');
    expect(ticks).toHaveLength(2);
    for (const e of smalls) e.hp = 0;
    const ev2: DomainEvent[] = [];
    for (let i = 0; i < 6; i++) ev2.push(...step(s, cs));
    expect(ev2.filter((e) => e.type === 'enemySplit')).toHaveLength(0);
  });
  it('누출로 사라지면 나뉘지 않음', () => {
    const { s, cs } = arena([]);
    put(cs, 'E06', [10, 3], [11, 3], { progress: 0.99, speed: 1 });
    const ev = step(s, cs);
    expect(ev.filter((e) => e.type === 'enemyLeaked')).toHaveLength(1);
    for (let i = 0; i < 10; i++) ev.push(...step(s, cs));
    expect(ev.filter((e) => e.type === 'enemySplit' || e.type === 'enemySpawned')).toHaveLength(0);
  });
  it('범위 공격으로 여러 마리가 같은 틱에 죽어도 결정적(spawnId 순, 같은 결과)', () => {
    const run = () => {
      const { s, cs } = arena([{ ...tower('C05', [5, 1]), entityId: 'tower-777' }]);
      for (let k = 0; k < 4; k++) put(cs, 'E06', [5, 3], [6, 3], { hp: 3, progress: k * 0.1 });
      const ev: DomainEvent[] = [];
      for (let i = 0; i < 40; i++) ev.push(...step(s, cs));
      return ev;
    };
    const a = run();
    expect(a.filter((e) => e.type === 'enemySplit').map((e) => e.spawnId)).toEqual([1, 2, 3, 4]);
    expect(a.filter((e) => e.type === 'enemySpawned')).toHaveLength(8);
    expect(run()).toEqual(a);
  });
  it('작은 분열체가 남아 있으면 웨이브가 끝나지 않음', () => {
    const { s, cs } = arena([tower('C03', [5, 2])]);
    cs.schedule = [];
    put(cs, 'E06', [5, 3], [6, 3], { hp: 1 });
    step(s, cs);
    expect(cs.outcome).toBeNull();
    expect(cs.summons.length + cs.enemies.length).toBeGreaterThan(0);
  });
});

describe('1-D2 균열 군주', () => {
  it('균열 갑옷: 반경 1.5 안 다른 적 물리 피해에 방어 +2, 밖·원소·보스 자신은 그대로', () => {
    const hitOn = (cell: Cell, cardId = 'C03', target = 'E01') => {
      const { s, cs } = arena([tower(cardId, [cell[0], cell[1] - 1])]);
      put(cs, 'E07', [5, 3], [6, 3], { hp: 1e6, maxHp: 1e6, boss: { nextRamTick: 1e9, warnTick: 1e9, summoned: false, nextOppTick: 1e9, oppWarnTick: 1e9 } });
      const e = put(cs, target, cell, [cell[0] + 1, cell[1]]);
      const before = e.hp;
      step(s, cs);
      return before - e.hp;
    };
    expect(hitOn([6, 3])).toBe(8 - 2); // 오라 안: 물리 8 − (0+2)
    expect(hitOn([8, 3])).toBe(8); // 밖(거리 3)
    expect(hitOn([6, 3], 'C04')).toBe(3); // 화염은 방어 무시
  });
  it('반대편 균열: 등장 6초 뒤 다른 입구에서 질주체 3마리(0.3초), 2초 전 경고, 12초마다, 보스가 죽으면 새 소환 멈춤', () => {
    const raw: RawContent = clone(RAW_DEFAULT_CONTENT);
    (raw.maps as unknown[]).push({ id: 'T2', name: 't', width: 12, height: 8, spawns: [[0, 1], [0, 6]], core: [11, 3], obstacles: [] });
    (raw.stages as { testStages: unknown[] }).testStages.push({ id: 'T-B', name: 't', mapId: 'T2', deckRule: 'prototype', waves: [{ groups: [['E07', 1, 1, 0]] }] });
    const c = contentForStage(loadContent(raw), 'T-B');
    const g = DeckFortressGame.create(c, 1, c.starterDeck, {});
    g.execute({ kind: 'startCombat', commandId: 's' });
    const ev: { t: number; e: DomainEvent }[] = [];
    for (let i = 0; i < 20 * 20; i++) for (const e of g.advanceTicks(1)) ev.push({ t: g.debugCombat()?.tick ?? -1, e });
    const warn = ev.filter((x) => x.e.type === 'bossSummonWarning');
    const summon = ev.filter((x) => x.e.type === 'bossSummon');
    // 보스 틱 20 등장 → 경고 20+120−40=100, 소환 140, 다음 소환 380
    expect(warn.map((x) => [x.t, x.e.spawn])).toEqual([[100, 1], [340, 1]]);
    expect(summon.map((x) => [x.t, x.e.spawn, x.e.count])).toEqual([[140, 1, 3], [380, 1, 3]]);
    const spawned = ev.filter((x) => x.e.type === 'enemySpawned' && x.e.enemyId === 'E02');
    expect(spawned.slice(0, 3).map((x) => [x.t, x.e.spawn])).toEqual([[141, 1], [147, 1], [153, 1]]);
  });
});
