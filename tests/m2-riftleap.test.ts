// M2 2-9 보스 새 안(명세 5.5): E07 균열 도약 + 반대편 균열 소환 칸 "midPath"
import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent } from '../src/core/api';
import { createCombat, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import type { DomainState, StructureState } from '../src/core/state';
import { applyContentOverride, loadContent, RAW_DEFAULT_CONTENT, type RawContent, type Content } from '../src/content';
import { contentForStage } from '../src/core/stage';
import { DeckFortressGame } from '../src/core/game';
import { distAt, nextStep } from '../src/core/grid';
import { newGame } from './helpers';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** 장애물 없는 입구 2개 맵 T2 + 보스 1마리 스테이지, E07에 도약·균열 칸 */
function leapContent(cells = 3, triggerSkippedTraps = false): Content {
  const raw: RawContent = applyContentOverride(clone(RAW_DEFAULT_CONTENT), {
    enemies: { E07: { bossPatterns: { riftLeap: { hpThresholds: [0.66, 0.33], cells, windup: 1.0, minDistToCore: 2, triggerSkippedTraps }, oppositeSpawn: { spawnAt: 'midPath', minDistToCore: 4 } } } },
  } as never);
  (raw.maps as unknown[]).push({ id: 'T2', name: 't', width: 12, height: 8, spawns: [[0, 1], [0, 6]], core: [11, 3], obstacles: [] });
  (raw.stages as { testStages: unknown[] }).testStages.push({ id: 'T-B', name: 't', mapId: 'T2', deckRule: 'prototype', waves: [{ groups: [['E07', 1, 1, 0]] }] });
  return contentForStage(loadContent(raw), 'T-B');
}
let seq = 0;
const struct = (cardId: string, cell: Cell): StructureState => ({ entityId: `s-${String(++seq).padStart(3, '0')}`, cardId, anchor: cell, rotation: 0, cells: [cell], level: 1, originalBuildCost: 2, placedWave: 1 });
function arena(c: Content, structures: StructureState[] = []): { s: DomainState; cs: CombatState } {
  const s = newGame(1).debugState();
  s.structures = structures; s.coreHp = 1000; s.phase = 'combat';
  const cs = createCombat(c, s);
  cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
  return { s, cs };
}
function boss(c: Content, cs: CombatState, cell: Cell, hpRatio: number, over: Partial<EnemyRt> = {}): EnemyRt {
  const d = c.enemies.get('E07')!;
  const next = nextStep(c.board, cs.dist, cell) ?? cell;
  const e: EnemyRt = {
    spawnId: cs.nextSpawnId++, enemyId: 'E07', hp: d.hp * hpRatio, maxHp: d.hp, speed: d.speed, armor: d.armor, leak: d.leak, slowMultiplier: d.slowMultiplier,
    cell, next, progress: 0, slowAmount: 0, slowUntilTick: 0, spawnIndex: 0,
    boss: { nextRamTick: 1e9, warnTick: 1e9, summoned: false, nextOppTick: 1e9, oppWarnTick: 1e9, leapNext: 0 }, ...over,
  };
  cs.enemies.push(e);
  return e;
}
const step = (c: Content, s: DomainState, cs: CombatState) => { const ev: DomainEvent[] = []; stepTick(c, s, cs, ev); return ev; };
const ahead = (c: Content, cs: CombatState, from: Cell, n: number): Cell => { let cur = from; for (let k = 0; k < n; k++) cur = nextStep(c.board, cs.dist, cur)!; return cur; };

describe('E07 균열 도약', () => {
  const c = leapContent();
  it('데이터: windup 1.0초 = 20틱, 기준 0.66·0.33', () => {
    expect(c.enemies.get('E07')!.bossPatterns!.riftLeap).toEqual({ hpThresholds: [0.66, 0.33], cells: 3, windupTicks: 20, minDistToCore: 2, triggerSkippedTraps: false });
  });
  it('HP 66% 위면 안 함. 아래로 가면 준비 1초(이동 멈춤) → 길 따라 3칸 앞으로 순간이동', () => {
    const { s, cs } = arena(c);
    const e = boss(c, cs, [2, 3], 0.7);
    expect(step(c, s, cs).some((x) => x.type === 'riftLeapWindup')).toBe(false);
    e.cell = [2, 3]; e.next = nextStep(c.board, cs.dist, e.cell)!; e.progress = 0;
    e.hp = e.maxHp * 0.6;
    const ev = step(c, s, cs);
    const w = ev.find((x) => x.type === 'riftLeapWindup')!;
    const to = ahead(c, cs, [2, 3], 3);
    expect(w).toMatchObject({ spawnId: e.spawnId, from: [2, 3], to, seconds: 1 });
    for (let t = 1; t < 20; t++) {
      const ev2 = step(c, s, cs);
      expect(ev2.some((x) => x.type === 'riftLeap')).toBe(false);
      expect([e.cell, e.progress]).toEqual([[2, 3], 0]); // 멈춤
    }
    const done = step(c, s, cs).find((x) => x.type === 'riftLeap')!;
    expect(done).toMatchObject({ spawnId: e.spawnId, from: [2, 3], to });
    expect(e.cell).toEqual(to);
    expect(e.boss!.leap).toBeUndefined();
  });
  it('준비 중에도 공격은 받는다', () => {
    const { s, cs } = arena(c, [struct('C03', [2, 2])]);
    const e = boss(c, cs, [2, 3], 0.6);
    const hp0 = e.hp;
    for (let t = 0; t < 20; t++) step(c, s, cs);
    expect(e.hp).toBeLessThan(hp0);
  });
  it('한 틱에 두 기준을 같이 넘으면 1번만, 다음 기준은 도약 뒤에 — 최대 2번', () => {
    const { s, cs } = arena(c);
    const e = boss(c, cs, [1, 3], 0.2, { speed: 0 });
    const all: DomainEvent[] = [];
    for (let t = 0; t < 80; t++) all.push(...step(c, s, cs));
    const w = all.filter((x) => x.type === 'riftLeapWindup');
    const l = all.filter((x) => x.type === 'riftLeap');
    expect([w.length, l.length]).toEqual([2, 2]);
    expect(e.cell).toEqual(ahead(c, cs, [1, 3], 6));
  });
  it('기지 거리 2칸보다 가까이 안 감(거리 3 → 거리 2 칸), 이미 2 이하면 도약 없음', () => {
    const { s, cs } = arena(c);
    const e = boss(c, cs, [8, 3], 0.6, { speed: 0 }); // 기지 (11,3)까지 3
    const w = step(c, s, cs).find((x) => x.type === 'riftLeapWindup')!;
    expect(distAt(c.board, cs.dist, w.to as Cell)).toBe(2);
    const { s: s2, cs: cs2 } = arena(c);
    const e2 = boss(c, cs2, [9, 3], 0.6, { speed: 0 });
    expect(step(c, s2, cs2).some((x) => x.type === 'riftLeapWindup')).toBe(false);
    expect(e2.boss!.leapNext).toBe(1); // 기준은 씀
    void e;
  });
  it('지나친 칸의 덫은 발동하지 않고 남는다, 둔화는 그대로', () => {
    const { s, cs } = arena(c, [struct('R04', [4, 3])]);
    const e = boss(c, cs, [2, 3], 0.6, { speed: 0 });
    // 덫 칸을 지나는 길인지 확인
    const path = [ahead(c, cs, [2, 3], 1), ahead(c, cs, [2, 3], 2)];
    expect(path).toContainEqual([4, 3]);
    e.slowAmount = 0.3; e.slowUntilTick = 1e6;
    const all: DomainEvent[] = [];
    for (let t = 0; t < 21; t++) all.push(...step(c, s, cs));
    expect(all.some((x) => x.type === 'riftLeap')).toBe(true);
    expect(all.some((x) => x.type === 'trapTriggered' && x.spawnId === e.spawnId)).toBe(false);
    expect(cs.traps).toHaveLength(1);
    expect([e.slowAmount, e.slowUntilTick]).toEqual([0.3, 1e6]);
  });
  it('착지 칸이 준비 중에 막히면 도약 취소(제자리)', () => {
    const { s, cs } = arena(c);
    const e = boss(c, cs, [2, 3], 0.6, { speed: 0 });
    const w = step(c, s, cs).find((x) => x.type === 'riftLeapWindup')!;
    const to = w.to as Cell;
    (cs.dist as Int16Array)[to[1] * c.board.width + to[0]] = -1;
    const all: DomainEvent[] = [];
    for (let t = 0; t < 21; t++) all.push(...step(c, s, cs));
    expect(all.some((x) => x.type === 'riftLeap')).toBe(false);
    expect(e.cell).toEqual([2, 3]);
  });
  it('GameView 적 항목 leap { to, secondsLeft } (이어하기·그리기용)', () => {
    const g = DeckFortressGame.create(c, 1, c.starterDeck, {});
    g.execute({ kind: 'startCombat', commandId: 's' });
    while (!g.view().enemies.some((e) => e.boss)) g.advanceTicks(1);
    const cs = g.debugCombat() as CombatState;
    const b = cs.enemies.find((e) => e.boss)!;
    b.hp = b.maxHp * 0.5;
    g.advanceTicks(1);
    const v = g.view().enemies.find((e) => e.boss)!;
    expect(v.leap).toEqual({ to: b.boss!.leap!.to, secondsLeft: 1 });
    g.advanceTicks(10);
    expect(g.view().enemies.find((e) => e.boss)!.leap!.secondsLeft).toBeCloseTo(0.5, 9);
  });
});

describe('지나친 덫 발동 (명세 5.6 ①, triggerSkippedTraps)', () => {
  const c = leapContent(3, true);
  it('출발 다음 ~ 착지 앞 칸의 덫이 착지 틱에 길 순서대로 1번씩, 착지 칸 덫은 평소대로', () => {
    const { s, cs } = arena(c, [struct('R04', [4, 3]), struct('R04', [3, 3]), struct('R04', [5, 3])]);
    const e = boss(c, cs, [2, 3], 0.6, { speed: 0 });
    const p1 = ahead(c, cs, [2, 3], 1), p2 = ahead(c, cs, [2, 3], 2), land = ahead(c, cs, [2, 3], 3);
    expect([p1, p2, land]).toEqual([[3, 3], [4, 3], [5, 3]]);
    const ids = Object.fromEntries(cs.traps.map((t) => [String(t.cell), t.entityId]));
    step(c, s, cs);
    const hp0 = e.hp;
    let ev: DomainEvent[] = [];
    for (let t = 0; t < 20; t++) ev = step(c, s, cs);
    const traps = ev.filter((x) => x.type === 'trapTriggered' && x.spawnId === e.spawnId);
    expect(traps.map((x) => [x.entityId, x.byLeap, x.order])).toEqual([[ids['3,3'], true, 0], [ids['4,3'], true, 1], [ids['5,3'], undefined, undefined]]);
    const leap = ev.find((x) => x.type === 'riftLeap')!;
    expect(leap.skippedTraps).toEqual([ids['3,3'], ids['4,3']]);
    expect(e.hp).toBe(hp0 - 3 * 3); // 물리 5 − 방어 2 = 3씩 3번
  });
  it('재사용 대기 중인 덫은 지나칠 때 발동하지 않는다', () => {
    const { s, cs } = arena(c, [struct('R04', [3, 3])]);
    const e = boss(c, cs, [2, 3], 0.6, { speed: 0 });
    step(c, s, cs);
    e.trapReady = { [cs.traps[0]!.entityId]: 1e9 };
    let ev: DomainEvent[] = [];
    for (let t = 0; t < 20; t++) ev = step(c, s, cs);
    expect(ev.some((x) => x.type === 'riftLeap')).toBe(true);
    expect(ev.some((x) => x.type === 'trapTriggered')).toBe(false);
  });
});

describe('반대편 균열 소환 칸 midPath', () => {
  const c = leapContent();
  it('경고·소환 이벤트에 칸, 반대 입구→기지 길에서 기지 거리 floor(D/2)(4 이상) 칸에서 질주체가 나온다', () => {
    const g = DeckFortressGame.create(c, 1, c.starterDeck, {});
    g.execute({ kind: 'startCombat', commandId: 's' });
    const ev: { t: number; e: DomainEvent }[] = [];
    for (let i = 0; i < 400 && !ev.some((x) => x.e.type === 'enemySpawned' && x.e.enemyId === 'E02'); i++) for (const e of g.advanceTicks(1)) ev.push({ t: g.debugCombat()!.tick, e });
    const cs = g.debugCombat()!;
    const D = distAt(c.board, cs.dist, [0, 6]);
    const warn = ev.find((x) => x.e.type === 'bossSummonWarning')!.e;
    const sum = ev.find((x) => x.e.type === 'bossSummon')!.e;
    expect(distAt(c.board, cs.dist, warn.cell as Cell)).toBe(Math.max(Math.floor(D / 2), 4));
    expect(sum.cell).toEqual(warn.cell);
    // 입구 2에서 기지로 가는 거리장 길 위의 칸
    const path: Cell[] = [[0, 6]];
    while (true) { const n = nextStep(c.board, cs.dist, path.at(-1)!); if (!n) break; path.push(n); }
    expect(path).toContainEqual(warn.cell);
    const runner = cs.enemies.find((e) => e.enemyId === 'E02')!;
    expect(runner.cell).toEqual(warn.cell);
  });
  it('기본 데이터(m2-004): 소환은 입구 그대로, 도약은 확정안 값', () => {
    const base = loadContent(RAW_DEFAULT_CONTENT);
    expect(base.enemies.get('E07')!.bossPatterns!.oppositeSpawn!.spawnAt).toBe('entrance');
    // m2-004(명세 5.6 확정안): 도약 3칸·준비 1초·지나친 덫 발동, HP 1,000. 균열 칸 소환은 데이터에 안 씀
    expect(base.enemies.get('E07')!.bossPatterns!.riftLeap).toEqual({ hpThresholds: [0.66, 0.33], cells: 3, windupTicks: 20, minDistToCore: 2, triggerSkippedTraps: true });
    expect(base.enemies.get('E07')!.hp).toBe(1000);
  });
});
