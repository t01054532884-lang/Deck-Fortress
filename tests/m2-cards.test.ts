// M2 1-E2 새 카드(N03·N05·N06·C10·C11·C12·R02·R05·H01·H03·L04)와 버프 상한(M2 §9.1·9.5)
import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent, Rotation } from '../src/core/api';
import { computeBuffs } from '../src/core/adjacency';
import { createCombat, effectiveTowerStats, stepTick, type CombatState, type EnemyRt } from '../src/sim/combat';
import type { DomainState, StructureState } from '../src/core/state';
import { applyContentOverride, checkDeck, loadContent, RAW_DEFAULT_CONTENT } from '../src/content';
import { content as base, gameFromState, newGame, play, cid } from './helpers';

let seq = 0;
const st = (cardId: string, cell: Cell, rotation: Rotation = 0, c = base): StructureState => {
  const def = c.cards.get(cardId)!;
  const prefix = { tower: 'tower', construction: 'wall', support: 'support', trap: 'trap', tactic: 'x' }[def.kind];
  const cells = def.footprint.length > 1 ? def.footprint.map(([x, y]) => [cell[0] + x, cell[1] + y] as Cell) : [cell];
  return { entityId: `${prefix}-${String(++seq).padStart(3, '0')}`, cardId, anchor: cell, rotation, cells, level: 1, originalBuildCost: def.cost, placedWave: 1 };
};
const statsOf = (structures: StructureState[], cardId: string, c = base) => {
  const s = structures.find((x) => x.cardId === cardId)!;
  return effectiveTowerStats(c.cards.get(cardId)!.tower!, computeBuffs(c, structures).get(s.entityId) ?? [], c.balance.buffCaps);
};
function arena(structures: StructureState[], c = base, mut?: (s: DomainState) => void): { s: DomainState; cs: CombatState } {
  const s = newGame(1).debugState();
  s.structures = structures; s.coreHp = 1000; s.phase = 'combat';
  mut?.(s);
  const cs = createCombat(c, s);
  cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
  return { s, cs };
}
const put = (cs: CombatState, enemyId: string, cell: Cell, over: Partial<EnemyRt> = {}): EnemyRt => {
  const d = base.enemies.get(enemyId)!;
  const e: EnemyRt = { spawnId: cs.nextSpawnId++, enemyId, hp: 1e4, maxHp: 1e4, speed: 0, armor: d.armor, leak: d.leak, slowMultiplier: 1, cell, next: [cell[0] + 1, cell[1]], progress: 0, slowAmount: 0, slowUntilTick: 0, spawnIndex: 0, ...over };
  cs.enemies.push(e);
  return e;
};
const step = (s: DomainState, cs: CombatState, c = base) => { const ev: DomainEvent[] = []; stepTick(c, s, cs, ev); return ev; };

describe('사거리 효과(C10·N05)·자기 조건(N03·H01)', () => {
  it('N03 장궁탑: 인접 방벽 1개 이상이면 사거리 +0.5(덫·지원은 방벽 아님)', () => {
    expect(statsOf([st('N03', [4, 2])], 'N03').range).toBe(5);
    expect(statsOf([st('N03', [4, 2]), st('C01', [4, 3])], 'N03').range).toBe(5.5);
    expect(statsOf([st('N03', [4, 2]), st('R04', [4, 3])], 'N03').range).toBe(5);
    expect(statsOf([st('N03', [4, 2]), st('C09', [4, 3])], 'N03').range).toBe(5);
  });
  it('H01 성벽 포대: 방벽 2개 이상이면 사거리 +1·피해 ×1.2, 1개면 없음', () => {
    expect(statsOf([st('H01', [4, 2]), st('C01', [4, 3])], 'H01')).toMatchObject({ range: 3, damage: 14 });
    const two = statsOf([st('H01', [4, 2]), st('C01', [4, 3]), st('N01', [5, 2])], 'H01');
    expect(two.range).toBe(4);
    expect(two.damage).toBeCloseTo(14 * 1.2 * 1.1, 9); // 보강 성벽 +10%도 곱함
  });
  it('N05 감시 초소: 인접 공격탑 사거리 +0.25(자기 자신 제외), C10 증폭기 +0.5와 더해 +0.75, 같은 이름은 큰 값 하나', () => {
    expect(statsOf([st('C03', [4, 2]), st('N05', [5, 2])], 'C03').range).toBe(3.75);
    expect(statsOf([st('N05', [5, 2])], 'N05').range).toBe(3);
    expect(statsOf([st('C03', [4, 2]), st('N05', [5, 2]), st('C10', [3, 2])], 'C03').range).toBe(4.25);
    expect(statsOf([st('C03', [4, 2]), st('C10', [5, 2]), st('C10', [3, 2])], 'C03').range).toBe(4);
  });
  it('사거리 상한 +1.0: 장궁 +0.5 + 증폭 +0.5 + 감시 +0.25 → +1.0', () => {
    const s = [st('N03', [4, 2]), st('C01', [4, 3]), st('C10', [5, 2]), st('N05', [3, 2])];
    expect(statsOf(s, 'N03').range).toBe(6);
  });
});

describe('버프 상한(피해 ×2.0, 간격 ×0.6)', () => {
  it('피해 배율은 곱한 뒤 ×2.0으로, 간격은 ×0.6으로 자른다', () => {
    const c = loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { cards: { N01: { adjacentEffect: { multiplier: 3 } }, C09: { adjacentEffect: { multiplier: 0.3 } } } }));
    const s = [st('C03', [4, 2], 0, c), st('N01', [4, 3], 0, c), st('C09', [5, 2], 0, c)];
    const t = statsOf(s, 'C03', c);
    expect(t.damage).toBe(16);
    expect(t.intervalTicks).toBe(Math.round(15 * 0.6));
  });
  it('지금 1차 세트 최대 조합(공명로 3종 + 보강)은 상한 밑 — 기존 수치 그대로', () => {
    const s = [st('H02', [5, 3]), st('C03', [6, 3]), st('C06', [4, 3]), st('N04', [5, 2]), st('N01', [6, 4])];
    expect(statsOf(s, 'C03').damage).toBeCloseTo(8 * 1.2 * 1.1, 9);
  });
});

describe('R02 번개탑·R05 T자 방벽', () => {
  it('번개 7(방어 무시) + 1칸 안 다른 적 1마리에 70%', () => {
    const { s, cs } = arena([st('R02', [4, 2])]);
    const a = put(cs, 'E03', [4, 3], { progress: 0.5 });
    const b = put(cs, 'E03', [3, 3], { progress: 0.5 }); // a와 거리 1
    const far = put(cs, 'E03', [1, 3]);
    const ev = step(s, cs);
    expect(1e4 - a.hp).toBe(7);
    expect(1e4 - b.hp).toBeCloseTo(4.9, 6);
    expect(far.hp).toBe(1e4);
    expect(ev.filter((e) => e.type === 'enemyHit').map((e) => [e.damageType, e.chain ?? false])).toEqual([['lightning', false], ['lightning', true]]);
  });
  it('T자 방벽: 4칸, 회전마다 모양 정규화', () => {
    const g = gameFromState((s) => { s.supply = 12; s.openingMulliganUsed = true; s.cards.push({ instanceId: 'card-960', cardId: 'R05' }); s.zones.hand.push('card-960'); });
    expect(g.preview('card-960', [4, 2], 0).cells).toEqual([[4, 2], [5, 2], [6, 2], [5, 3]]);
    expect(g.preview('card-960', [4, 2], 90).cells).toHaveLength(4);
    expect(new Set(([0, 90, 180, 270] as Rotation[]).map((r) => JSON.stringify(g.preview('card-960', [4, 2], r).cells))).size).toBe(4);
  });
});

describe('H03 용광로', () => {
  it('인접 화염·박격 피해 ×1.25, 다른 탑은 그대로', () => {
    expect(statsOf([st('C04', [4, 2]), st('H03', [5, 2])], 'C04').damage).toBeCloseTo(3.75, 9);
    expect(statsOf([st('C05', [4, 2]), st('H03', [5, 2])], 'C05').damage).toBe(15);
    expect(statsOf([st('C03', [4, 2]), st('H03', [5, 2])], 'C03').damage).toBe(8);
  });
  it('인접 화염탑이 맞힌 적에 화상(1초마다 1, 3초, 방어 무시), 독과 동시에', () => {
    const { s, cs } = arena([st('C04', [4, 2]), st('H03', [5, 2]), st('R03', [3, 2])]);
    put(cs, 'E03', [4, 3]);
    const hits: DomainEvent[] = [];
    for (let i = 0; i < 70; i++) hits.push(...step(s, cs));
    const burn = hits.filter((e) => e.type === 'enemyHit' && e.damageType === 'burn');
    expect(burn.length).toBeGreaterThanOrEqual(3);
    expect(burn.every((e) => e.amount === 1)).toBe(true);
    expect(hits.some((e) => e.damageType === 'poison')).toBe(true);
  });
});

describe('L04 과부하 발전소(반경 2, 8초 주기)', () => {
  it('켜짐(0~4초) 피해 ×1.4, 냉각(4~8초) 간격 ×1.5, 반경 밖 탑은 없음', () => {
    const { s, cs } = arena([st('C03', [4, 2]), st('L04', [5, 2]), st('C03', [9, 2])]);
    put(cs, 'E01', [4, 3]);
    put(cs, 'E01', [9, 3]);
    const fired: { tick: number; amount: number; by: string }[] = [];
    for (let i = 0; i < 200; i++) for (const e of step(s, cs)) if (e.type === 'enemyHit') fired.push({ tick: cs.tick, amount: Number(e.amount), by: String(e.entityId) });
    const near = fired.filter((f) => f.by === cs.towers[0]!.entityId);
    const farT = fired.filter((f) => f.by === cs.towers[1]!.entityId);
    expect(near.filter((f) => f.tick <= 80).every((f) => Math.abs(f.amount - 8 * 1.4) < 1e-9)).toBe(true);
    expect(near.filter((f) => f.tick > 80 && f.tick <= 160).every((f) => f.amount === 8)).toBe(true);
    // 냉각 중 발사 간격 = round(15 × 1.5) = 23틱
    const off = near.filter((f) => f.tick > 80 && f.tick <= 160).map((f) => f.tick);
    for (let i = 1; i < off.length; i++) expect(off[i]! - off[i - 1]!).toBe(23);
    expect(farT.every((f) => f.amount === 8)).toBe(true);
  });
  it('전설 1장 제한(story)', () => {
    const d = [{ cardId: 'L04', count: 2 }, { cardId: 'C01', count: 2 }, { cardId: 'C02', count: 2 }, { cardId: 'C03', count: 2 }, { cardId: 'C04', count: 2 }];
    expect(checkDeck(base, d, { rule: 'story', slots: 10 }).issues.map((i) => i.code)).toContain('too_many_legendary');
  });
});

describe('전술 C11·C12·N06', () => {
  const g0 = (mut?: (s: DomainState) => void) => gameFromState((s) => {
    s.supply = 12; s.openingMulliganUsed = true;
    for (const [id, cardId] of [['card-970', 'C11'], ['card-971', 'C12'], ['card-972', 'N06'], ['card-973', 'C11']] as const) { s.cards.push({ instanceId: id, cardId }); s.zones.hand.push(id); }
    mut?.(s);
  });
  it('C11 과부하: 공격탑이 없으면 쓸 수 없음, 내 공격탑 지정, 같은 탑 웨이브당 1회, 다음 전투 첫 10초 피해 ×1.5', () => {
    expect(g0().view().hand.find((h) => h.instanceId === 'card-970')).toMatchObject({ playable: false, reason: 'NO_TARGET_TOWER' });
    const g = g0((s) => { s.structures = [st('C03', [4, 2]), st('C01', [6, 6])]; });
    const [tw, wall] = g.view().structures.map((x) => x.entityId);
    expect(play(g, 'card-970', undefined, { targetEntityId: wall })).toEqual({ ok: false, reason: 'INVALID_TARGET' });
    expect(play(g, 'card-970', undefined, { targetEntityId: tw }).ok).toBe(true);
    expect(play(g, 'card-973', undefined, { targetEntityId: tw })).toEqual({ ok: false, reason: 'NO_TARGET_TOWER' });
    g.execute({ kind: 'startCombat', commandId: cid() });
    const amounts: [number, number][] = [];
    for (let i = 0; i < 20 * 20 && g.view().phase === 'combat'; i++) for (const e of g.advanceTicks(1)) if (e.type === 'enemyHit' && e.entityId === tw) amounts.push([g.debugCombat()!.tick, Number(e.amount)]);
    // 남은 체력보다 큰 피해는 남은 체력만큼 기록되므로 최댓값으로 본다
    expect(Math.max(...amounts.filter(([t]) => t <= 200).map(([, a]) => a))).toBe(12);
    expect(Math.max(...amounts.filter(([t]) => t > 200).map(([, a]) => a))).toBe(8);
  });
  it('C12 방어 개조: 최대 체력 +2·현재 +2, 한 전투 3회까지', () => {
    const g = g0((s) => { for (let k = 0; k < 3; k++) { s.cards.push({ instanceId: `card-98${k}`, cardId: 'C12' }); s.zones.hand.push(`card-98${k}`); } });
    expect(play(g, 'card-971').ok).toBe(true);
    expect(g.view()).toMatchObject({ coreHp: 22, coreMaxHp: 22 });
    expect(play(g, 'card-980').ok).toBe(true);
    g.execute({ kind: 'undo', commandId: cid() });
    expect(g.view().coreMaxHp).toBe(22); // 실행 취소로 되돌아감
    play(g, 'card-980'); play(g, 'card-981');
    expect(g.view().hand.find((h) => h.instanceId === 'card-982')).toMatchObject({ playable: false, reason: 'LIMIT_REACHED' });
  });
  it('N06 비상 보급: 보급 +1, 웨이브당 1회(다음 웨이브 다시 가능)', () => {
    const g = g0((s) => { s.supply = 5; s.cards.push({ instanceId: 'card-990', cardId: 'N06' }); s.zones.hand.push('card-990'); });
    expect(play(g, 'card-972').ok).toBe(true);
    expect(g.view().supply).toBe(6);
    expect(g.view().hand.find((h) => h.instanceId === 'card-990')).toMatchObject({ playable: false, reason: 'LIMIT_REACHED' });
    expect(g.debugState().supplyGainUsedThisWave).toBe(1);
  });
});

describe('뷰: L04 주기(pulse)·combatTick', () => {
  it('전투 중 L04 본체와 반경 안 공격탑에 pulse, 켜짐 4초 → 냉각 4초, statsNow와 같은 단계', () => {
    const g = gameFromState((s) => { s.structures = [st('C03', [4, 2]), st('L04', [5, 2]), st('C03', [10, 6])]; s.openingMulliganUsed = true; });
    const ids = g.view().structures.map((x) => x.entityId);
    expect(g.view().structures.some((x) => x.pulse)).toBe(false); // 준비 단계엔 없음
    expect(g.view().combatTick).toBeUndefined();
    g.execute({ kind: 'startCombat', commandId: cid() });
    const at = () => Object.fromEntries(g.view().structures.map((x) => [x.entityId, x.pulse]));
    expect(g.view().combatTick).toBe(0);
    expect(at()).toEqual({ [ids[0]!]: { on: true, secondsLeft: 4 }, [ids[1]!]: { on: true, secondsLeft: 4 }, [ids[2]!]: undefined });
    g.advanceTicks(79);
    expect(at()[ids[0]!]).toEqual({ on: true, secondsLeft: 0.05 });
    g.advanceTicks(1);
    expect(g.view().combatTick).toBe(80);
    expect(at()[ids[0]!]).toEqual({ on: false, secondsLeft: 4 });
    expect(at()[ids[1]!]).toEqual({ on: false, secondsLeft: 4 });
  });
});
