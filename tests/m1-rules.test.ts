// M1 1-E(N02 I자 방벽)·1-F(E04 앞 방패)·1-G(E05 보스 패턴)
import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent, Rotation } from '../src/core/api';
import { createCombat, isFrontOf, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import type { DomainState, StructureState } from '../src/core/state';
import { storyService as S } from '../src/core';
import { content, gameFromState, newGame, play } from './helpers';

let seq = 0;
const st = (cardId: string, cell: Cell, rotation: Rotation = 0): StructureState => {
  const def = content.cards.get(cardId)!;
  return { entityId: `${def.kind === 'tower' ? 'tower' : 'wall'}-${String(++seq).padStart(3, '0')}`, cardId, anchor: cell, rotation, cells: [cell], level: 1, originalBuildCost: def.cost, placedWave: 1 };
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
/** 적을 직접 놓기: 현재 칸 cell → 다음 칸 next(이동 방향) */
function put(cs: CombatState, enemyId: string, cell: Cell, next: Cell, over: Partial<EnemyRt> = {}): EnemyRt {
  const d = content.enemies.get(enemyId)!;
  const e: EnemyRt = { spawnId: cs.nextSpawnId++, enemyId, hp: d.hp, maxHp: d.hp, speed: 0, armor: d.armor, leak: d.leak, slowMultiplier: d.slowMultiplier, cell, next, progress: 0, slowAmount: 0, slowUntilTick: 0, ...over };
  if (d.frontShield) e.frontShield = d.frontShield.damageMultiplier;
  cs.enemies.push(e);
  return e;
}
const step = (s: DomainState, cs: CombatState) => { const ev: DomainEvent[] = []; stepTick(content, s, cs, ev); return ev; };

describe('1-E N02 I자 방벽', () => {
  const g0 = () => gameFromState((s) => {
    s.supply = 12; s.openingMulliganUsed = true;
    s.cards.push({ instanceId: 'card-930', cardId: 'N02' }); s.zones.hand.push('card-930');
  });
  it('회전 0 = 가로 2칸, 90 = 세로 2칸(180·270은 같은 모양)', () => {
    const g = g0();
    expect(g.preview('card-930', [4, 2], 0).cells).toEqual([[4, 2], [5, 2]]);
    expect(g.preview('card-930', [4, 2], 90).cells).toEqual([[4, 2], [4, 3]]);
    expect(g.preview('card-930', [4, 2], 180).cells).toEqual([[4, 2], [5, 2]]);
    expect(g.preview('card-930', [4, 2], 270).cells).toEqual([[4, 2], [4, 3]]);
  });
  it('통행 불가: 길을 완전히 막으면 거절, 설치하면 경로가 돌아감', () => {
    const g = gameFromState((s) => {
      s.supply = 12; s.openingMulliganUsed = true;
      s.structures = [st('C01', [1, 0]), st('C01', [1, 1]), st('C01', [1, 2]), st('C01', [1, 5]), st('C01', [1, 6]), st('C01', [1, 7])];
      s.cards.push({ instanceId: 'card-931', cardId: 'N02' }); s.zones.hand.push('card-931');
    });
    expect(play(g, 'card-931', [1, 3], { rotation: 90 })).toEqual({ ok: false, reason: 'BLOCKS_PATH' });
    const g2 = g0();
    const before = g2.view().path.length;
    expect(play(g2, 'card-930', [5, 3], { rotation: 90 }).ok).toBe(true);
    expect(g2.view().path.length).toBeGreaterThan(before);
    expect(g2.view().structures[0]).toMatchObject({ cardId: 'N02', cells: [[5, 3], [5, 4]], rotation: 90 });
  });
});

describe('1-F E04 앞 방패(×0.5)', () => {
  // 방패체가 (5,3) → (6,3) 오른쪽으로 이동 중
  const shieldAt = (towerCell: Cell, cardId = 'C03') => {
    const { s, cs } = arena([st(cardId, towerCell)]);
    const e = put(cs, 'E04', [5, 3], [6, 3]);
    step(s, cs);
    return content.enemies.get('E04')!.hp - e.hp;
  };
  it('앞쪽 탑: 피해 ×0.5, 옆·뒤 탑: 그대로(물리 8 − 방어 1 = 7)', () => {
    expect(shieldAt([7, 3])).toBe(3.5); // 앞
    expect(shieldAt([6, 1])).toBe(3.5); // 앞쪽 대각선(h·v > 0)
    expect(shieldAt([5, 1])).toBe(7); // 정확히 옆(h·v = 0)은 앞 아님
    expect(shieldAt([3, 3])).toBe(7); // 뒤
  });
  it('방향 판정 함수: 멈춤(방향 없음)이면 앞 아님', () => {
    const { cs } = arena([]);
    const e = put(cs, 'E04', [5, 3], [5, 3]);
    expect(isFrontOf(e, [8, 3])).toBe(false);
  });
  it('박격포는 쏜 탑 위치로 판정, 독 지속 피해·덫은 방패 무시', () => {
    // 박격포가 앞쪽(오른쪽)에서 쏨
    const front = arena([st('C05', [8, 3])]);
    const e1 = put(front.cs, 'E04', [5, 3], [6, 3]);
    for (let i = 0; i < 10; i++) step(front.s, front.cs);
    expect(content.enemies.get('E04')!.hp - e1.hp).toBe((12 - 1) * 0.5);
    const back = arena([st('C05', [2, 3])]);
    const e2 = put(back.cs, 'E04', [5, 3], [6, 3]);
    for (let i = 0; i < 10; i++) step(back.s, back.cs);
    expect(content.enemies.get('E04')!.hp - e2.hp).toBe(12 - 1);
    // 독: 독탑이 앞쪽이어도 지속 피해는 그대로 2
    const pz = arena([st('R03', [7, 3])]);
    put(pz.cs, 'E04', [5, 3], [6, 3]);
    const hits: DomainEvent[] = [];
    for (let i = 0; i < 25; i++) hits.push(...step(pz.s, pz.cs));
    expect(hits.filter((h) => h.type === 'enemyHit').map((h) => h.amount)).toEqual([2]);
  });
  it('막힌 피해는 이벤트 shielded, 뷰에 heading·frontShield', () => {
    const { s, cs } = arena([st('C03', [7, 3])]);
    put(cs, 'E04', [5, 3], [6, 3]);
    expect(step(s, cs).find((e) => e.type === 'enemyHit')).toMatchObject({ shielded: true, amount: 3.5 });
  });
});

describe('1-G E05 보스 패턴', () => {
  const bossArena = (towers: StructureState[]) => {
    const r = arena(towers);
    r.cs.schedule = [{ tick: 1, enemyId: 'E05' }, { tick: 1e9, enemyId: 'E01' }];
    return r;
  };
  it('공성 망치: 등장 4초 뒤 첫 발동, 0.8초 전 경고, 반경 2 안 가장 가까운 탑 3초 멈춤, 8초마다', () => {
    const { s, cs } = bossArena([st('C03', [1, 2]), st('C03', [1, 5])]);
    const ev: { tick: number; e: DomainEvent }[] = [];
    for (let i = 0; i < 20 * 13; i++) for (const e of step(s, cs)) if (e.type === 'bossWarning' || e.type === 'towerStunned') ev.push({ tick: cs.tick, e });
    // 보스는 틱 1에 (0,3)에서 등장, 속도 0.5 → 4초 뒤(틱 81) 위치 x≈2 → (1,2)가 가장 가까움
    expect(ev.slice(0, 2).map((x) => [x.tick, x.e.type])).toEqual([[65, 'bossWarning'], [81, 'towerStunned']]);
    expect(ev[1]!.e).toMatchObject({ entityId: 'tower-' + String(seq - 1).padStart(3, '0'), untilTick: 81 + 60 });
    const stunned = cs.towers.find((t) => t.entityId === ev[1]!.e.entityId)!;
    expect(stunned.stunnedUntilTick).toBeGreaterThan(0);
    // 경고·발동은 8초(160틱) 간격으로만 일어난다
    for (const x of ev) expect((x.tick - (x.e.type === 'bossWarning' ? 65 : 81)) % 160).toBe(0);
  });
  it('멈춘 탑은 쏘지 않는다', () => {
    const { s, cs } = bossArena([st('C03', [1, 2])]);
    const fired: number[] = [];
    for (let i = 0; i < 20 * 10; i++) for (const e of step(s, cs)) if (e.type === 'towerFired') fired.push(cs.tick);
    expect(fired.some((t) => t > 81 && t < 141)).toBe(false);
    expect(fired.some((t) => t >= 141)).toBe(true);
  });
  it('그림자 부르기: HP 50% 아래로 처음 내려갈 때 그 자리에서 그림자 6마리(0.3초 간격), 한 번만', () => {
    const { s, cs } = arena([]);
    const boss = put(cs, 'E05', [5, 3], [6, 3]);
    boss.boss = { nextRamTick: 1e9, warnTick: 1e9, summoned: false, nextOppTick: 1e9, oppWarnTick: 1e9 };
    const half = boss.maxHp / 2;
    boss.hp = half + 1;
    step(s, cs);
    boss.hp = half - 1; // 50% 아래
    const ev: DomainEvent[] = [];
    ev.push(...step(s, cs));
    // 소환 예정: 보스 자리, 6틱(0.3초) 간격
    expect(cs.summons.map((x) => [x.enemyId, x.cell, x.tick - cs.tick])).toEqual(Array.from({ length: 6 }, (_, k) => ['E01', [5, 3], 1 + k * 6]));
    for (let i = 0; i < 40; i++) ev.push(...step(s, cs));
    const sp = ev.filter((e) => e.type === 'enemySpawned');
    expect(sp.map((e) => [e.enemyId, e.summoned])).toEqual(Array.from({ length: 6 }, () => ['E01', true]));
    expect(ev.filter((e) => e.type === 'bossSummon')).toHaveLength(1);
    expect(cs.enemies.filter((e) => e.enemyId === 'E01')).toHaveLength(6);
    boss.hp = 100;
    for (let i = 0; i < 40; i++) ev.push(...step(s, cs));
    expect(ev.filter((e) => e.type === 'bossSummon')).toHaveLength(1);
  });
  it('소환이 남아 있으면 승리 아님', () => {
    const { s, cs } = arena([]);
    cs.schedule = [];
    cs.summons = [{ tick: 5, enemyId: 'E01', cell: [5, 3], next: [6, 3], progress: 0 }];
    step(s, cs);
    expect(cs.outcome).toBeNull();
  });
  it('결정성: 1-9 같은 시드·같은 배치면 같은 결과', () => {
    const run = () => {
      const p = S.newProfile();
      p.stages['1-8'] = { clears: 1, bestStars: 1 };
      const g = S.newStageGame(42, p, '1-9');
      const ev: DomainEvent[] = [];
      for (let w = 0; w < 10 && g.view().phase === 'prep'; w++) {
        for (const h of g.view().hand) {
          if (!h.playable || content.cards.get(h.cardId)!.kind !== 'tower') continue;
          const c = ([[3, 2], [3, 4], [7, 2], [7, 4], [4, 2], [4, 4], [8, 2], [8, 4]] as Cell[]).find((x) => g.preview(h.instanceId, x).valid);
          if (c) g.execute({ kind: 'playCard', commandId: `p${w}${h.instanceId}`, cardInstanceId: h.instanceId, cell: c });
        }
        g.execute({ kind: 'startCombat', commandId: `s${w}` });
        while (g.view().phase === 'combat') ev.push(...g.advance(0.5, 2));
      }
      return { ev, v: g.view() };
    };
    const a = run();
    const b = run();
    expect(b.ev).toEqual(a.ev);
    expect(b.v).toEqual(a.v);
  });
});
