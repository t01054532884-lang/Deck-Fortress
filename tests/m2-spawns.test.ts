// M2 1-A2 입구 2개: 로더·배치 검사(입구마다)·묶음 입구 번호·입구별 줄·뷰
import { describe, expect, it } from 'vitest';
import { loadContent, RAW_DEFAULT_CONTENT, type RawContent } from '../src/content';
import { DeckFortressGame } from '../src/core/game';
import { contentForStage } from '../src/core/stage';
import { buildSchedule } from '../src/sim/combat';
import { makeSave } from '../src/core/save';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 시험용: 입구 2개 맵 'T2'와 스테이지 'T-1'을 더한 콘텐츠 */
function withTwoSpawns(groups: unknown[][][], mapPatch: Record<string, unknown> = {}): RawContent {
  const raw = clone(RAW_DEFAULT_CONTENT);
  (raw.maps as unknown[]).push({ id: 'T2', name: '두 갈래', width: 12, height: 8, spawns: [[0, 1], [0, 6]], core: [11, 3], obstacles: [[5, 3], [5, 4]], ...mapPatch });
  (raw.stages as { testStages: unknown[] }).testStages.push({ id: 'T-1', name: '시험', mapId: 'T2', deckRule: 'prototype', waves: groups.map((g) => ({ groups: g })) });
  return raw;
}

describe('1-A2 입구 2개', () => {
  it('로더: 입구 2개 맵 읽기, 묶음 입구 번호 필수·범위, 입구 겹침·입구=기지·길 없음 오류', () => {
    const c = loadContent(withTwoSpawns([[['E01', 4, 0.6, 0], ['E01', 4, 0.6, 1]]]));
    const st = c.stages.get('T-1')!;
    expect(st.board.spawns).toEqual([[0, 1], [0, 6]]);
    expect(st.board.spawn).toEqual([0, 1]);
    expect(st.waves[0]!.groups.map((g) => g.spawn)).toEqual([0, 1]);
    expect(() => loadContent(withTwoSpawns([[['E01', 4, 0.6]]]))).toThrow(/입구 번호가 필요/);
    expect(() => loadContent(withTwoSpawns([[['E01', 4, 0.6, 2]]]))).toThrow(/입구 번호 2 범위 밖/);
    expect(() => loadContent(withTwoSpawns([[['E01', 4, 0.6, 0]]], { spawns: [[0, 1], [0, 1]] }))).toThrow(/두 입구가 같은 칸/);
    expect(() => loadContent(withTwoSpawns([[['E01', 4, 0.6, 0]]], { spawns: [[0, 1], [11, 3]] }))).toThrow(/입구와 기지가 같은 칸/);
    expect(() => loadContent(withTwoSpawns([[['E01', 4, 0.6, 0]]], { obstacles: [[0, 5], [1, 6], [0, 7], [1, 7]] }))).toThrow(/입구 2에서 기지까지 길이 없음/);
  });
  it('입구마다 따로 줄: 다른 입구는 웨이브 시작과 동시에, 같은 입구 묶음은 차례대로(+1.5초)', () => {
    const c = contentForStage(loadContent(withTwoSpawns([[['E01', 2, 0.6, 0], ['E02', 2, 0.5, 1], ['E03', 1, 1, 0]]])), 'T-1');
    const sch = buildSchedule(c, 1);
    expect(sch).toEqual([
      { tick: 20, enemyId: 'E01', spawn: 0 }, { tick: 20, enemyId: 'E02', spawn: 1 },
      { tick: 30, enemyId: 'E02', spawn: 1 }, { tick: 32, enemyId: 'E01', spawn: 0 },
      { tick: 62, enemyId: 'E03', spawn: 0 },
    ]);
  });
  it('한 입구만 막는 배치도 거부(BLOCKS_PATH), 덫은 두 입구 옆 모두 금지', () => {
    const c = contentForStage(loadContent(withTwoSpawns([[['E01', 4, 0.6, 0], ['E01', 4, 0.6, 1]]])), 'T-1');
    const g = DeckFortressGame.create(c, 1, c.starterDeck, {});
    const s = g.debugState();
    // 입구 2 (0,6) 둘레: (0,5)(1,6)(0,7)을 막으면 입구 2만 갇힘
    const wall = (x: number, y: number, n: number) => ({ entityId: `wall-${n}`, cardId: 'C01', anchor: [x, y] as [number, number], rotation: 0 as const, cells: [[x, y]] as [number, number][], level: 1, originalBuildCost: 1, placedWave: 1 });
    s.structures = [wall(0, 5, 901), wall(0, 7, 902)];
    s.cards.push({ instanceId: 'card-950', cardId: 'C01' }, { instanceId: 'card-951', cardId: 'R04' });
    s.zones.hand.push('card-950', 'card-951');
    s.supply = 12; s.openingMulliganUsed = true;
    const r = DeckFortressGame.restore(c, makeSave(c, 'PrepCheckpoint', s, [], []));
    // blockedSpawn: 끊기는 입구 번호(0부터) — 미리보기와 거절 결과 둘 다
    expect(r.preview('card-950', [1, 6], 0)).toMatchObject({ valid: false, reason: 'BLOCKS_PATH', blockedSpawn: [1] });
    expect(r.execute({ kind: 'playCard', commandId: 'x1', cardInstanceId: 'card-950', cell: [1, 6] })).toEqual({ ok: false, reason: 'BLOCKS_PATH', blockedSpawn: [1] });
    expect(r.preview('card-950', [4, 6], 0).blockedSpawn).toBeUndefined();
    expect(r.execute({ kind: 'playCard', commandId: 'x2', cardInstanceId: 'card-951', cell: [1, 6] })).toEqual({ ok: false, reason: 'TRAP_NEAR_SPAWN_CORE' });
    expect(r.execute({ kind: 'playCard', commandId: 'x3', cardInstanceId: 'card-951', cell: [1, 1] })).toEqual({ ok: false, reason: 'TRAP_NEAR_SPAWN_CORE' });
    expect(r.execute({ kind: 'playCard', commandId: 'x4', cardInstanceId: 'card-950', cell: [0, 6] })).toEqual({ ok: false, reason: 'ON_SPAWN' });
    expect(r.execute({ kind: 'playCard', commandId: 'x5', cardInstanceId: 'card-950', cell: [4, 6] }).ok).toBe(true);
  });
  it('뷰: board.spawns, 입구별 paths, nextWave 입구 번호, 미리보기 paths, 입구 2에서도 스폰', () => {
    const c = contentForStage(loadContent(withTwoSpawns([[['E01', 2, 0.6, 0], ['E02', 3, 0.5, 1]]])), 'T-1');
    const g = DeckFortressGame.create(c, 1, c.starterDeck, {});
    const v = g.view();
    expect(v.board.spawns).toEqual([[0, 1], [0, 6]]);
    expect(v.paths!.map((p) => p[0])).toEqual([[0, 1], [0, 6]]);
    expect(v.paths![0]).toEqual(v.path);
    expect(v.nextWave).toEqual([{ enemyId: 'E01', count: 2, spawn: 0 }, { enemyId: 'E02', count: 3, spawn: 1 }]);
    const card = v.hand.find((h) => h.cardId === 'C03' || h.cardId === 'C01')!;
    expect(g.preview(card.instanceId, [4, 6]).paths).toHaveLength(2);
    g.execute({ kind: 'startCombat', commandId: 's' });
    const ev = g.advanceTicks(25);
    expect(ev.filter((e) => e.type === 'enemySpawned').map((e) => [e.enemyId, e.spawn ?? 0])).toEqual([['E01', 0], ['E02', 1]]);
    const e2 = g.view().enemies.find((e) => e.enemyId === 'E02')!;
    expect(e2.y).toBeGreaterThan(4); // 아래 입구에서 출발
  });
  it('입구 1개 맵은 그대로(spawns·paths·nextWave.spawn 없음)', () => {
    const v = DeckFortressGame.create(loadContent(RAW_DEFAULT_CONTENT), 1).view();
    expect(v.board.spawns).toBeUndefined();
    expect(v.paths).toBeUndefined();
    expect(v.nextWave.every((w) => w.spawn === undefined)).toBe(true);
  });
});
