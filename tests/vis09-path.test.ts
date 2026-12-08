// VIS-09 (1팀) 경로 회귀: 입구 2개·경로 합류·좁은 길, 설치·취소·철거 뒤 경로 일치, 그린 경로 = 적이 실제로 걷는 길.
// 2팀 VIS-05(경로 레이어·후보 배치 새 경로 비교)가 view.path(s)·preview.path(s)를 그대로 그려도 되는지 보장한다.
import { describe, expect, it } from 'vitest';
import { loadContent, RAW_DEFAULT_CONTENT, type Content, type RawContent } from '../src/content';
import { DeckFortressGame } from '../src/core/game';
import { contentForStage } from '../src/core/stage';
import { makeSave } from '../src/core/save';
import { blockingCells } from '../src/core/placement';
import type { Cell, GameView } from '../src/core/api';
import type { DomainState, StructureState } from '../src/core/state';
import { botPrep } from '../src/sim/bots';
import { content } from './helpers';
import { M1_STAGE_DECKS, M2_STAGE_DECKS } from './balance/m1-decks';

const DECKS = { ...M1_STAGE_DECKS, ...M2_STAGE_DECKS };
const key = (c: Cell) => `${c[0]},${c[1]}`;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 독립 오라클: 장애물·막는 건물을 피한 BFS 거리(4방향). 코어 grid.ts를 쓰지 않는다 */
function bfs(c: Content, structures: readonly StructureState[]): Map<string, number> {
  const b = c.board;
  const blocked = new Set([...b.obstacles, ...blockingCells(c, structures)].map(key));
  const d = new Map<string, number>([[key(b.core), 0]]);
  const q: Cell[] = [b.core];
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: Cell = [x + dx!, y + dy!];
      if (n[0] < 0 || n[1] < 0 || n[0] >= b.width || n[1] >= b.height || blocked.has(key(n)) || d.has(key(n))) continue;
      d.set(key(n), d.get(key([x, y]))! + 1);
      q.push(n);
    }
  }
  return d;
}

/** 경로 검사: 입구에서 시작, 기지에서 끝, 4방향 한 칸씩, 막힌 칸 없음, 최단(BFS와 같은 길이) */
function expectValidPaths(c: Content, s: DomainState, v: Pick<GameView, 'path' | 'paths'>) {
  const b = c.board;
  const paths = v.paths ?? [v.path];
  expect(paths).toHaveLength(b.spawns.length);
  if (v.paths) expect(v.paths[0]).toEqual(v.path);
  const d = bfs(c, s.structures);
  const blocked = new Set([...b.obstacles, ...blockingCells(c, s.structures)].map(key));
  paths.forEach((p, i) => {
    expect(p[0]).toEqual(b.spawns[i]);
    expect(p.at(-1)).toEqual(b.core);
    expect(p.length - 1).toBe(d.get(key(b.spawns[i]!)));
    for (let k = 1; k < p.length; k++) {
      expect(Math.abs(p[k]![0] - p[k - 1]![0]) + Math.abs(p[k]![1] - p[k - 1]![1])).toBe(1);
      expect(blocked.has(key(p[k]!))).toBe(false);
    }
  });
  // 합류: 두 길이 한 칸에서 만나면 그 뒤로는 같은 길(갈라졌다 다시 만나지 않음)
  if (paths.length === 2) {
    const [a, bb] = paths as [Cell[], Cell[]];
    const ia = a.findIndex((cell) => bb.some((x) => key(x) === key(cell)));
    expect(ia).toBeGreaterThanOrEqual(0);
    const ib = bb.findIndex((x) => key(x) === key(a[ia]!));
    expect(a.slice(ia)).toEqual(bb.slice(ib));
  }
}

const twoSpawnStages = ['2-3', '2-4', '2-6', '2-8', '2-9'];

describe('VIS-09 경로: 실제 스테이지', () => {
  it('모든 스테이지 첫 준비: 경로가 최단·연속·기지 도착, 입구 2개 맵은 입구마다', () => {
    const all = [...content.stages.keys()].filter((id) => DECKS[id]);
    expect(all.length).toBeGreaterThanOrEqual(18);
    for (const id of all) {
      const c = contentForStage(content, id);
      const g = DeckFortressGame.create(c, 1, DECKS[id]!, { skipDeckRules: true });
      expectValidPaths(c, g.debugState(), g.view());
      expect(!!g.view().paths).toBe(c.board.spawns.length > 1);
    }
    for (const id of twoSpawnStages) expect(contentForStage(content, id).board.spawns).toHaveLength(2);
  });

  for (const id of ['1-9', ...twoSpawnStages]) {
    it(`${id}: 봇이 짓는 동안 매 준비 경로가 맞고, 적은 그린 경로 그대로 걷는다(입구별)`, () => {
      const c = contentForStage(content, id);
      const g = DeckFortressGame.create(c, 5, DECKS[id]!, { skipDeckRules: true });
      let checkedEnemies = 0;
      for (let w = 0; w < c.waves.length && g.view().phase === 'prep'; w++) {
        botPrep(g, c, 'maze', { towersFirstUntilWave: 1 });
        const v = g.view();
        expectValidPaths(c, g.debugState(), v);
        const drawn = (v.paths ?? [v.path]).map((p) => p.map(key));
        g.execute({ kind: 'startCombat', commandId: `s${w}` });
        // 전투 중 뷰 경로도 준비 때와 같다
        const cv = g.view();
        expect((cv.paths ?? [cv.path]).map((p) => p.map(key))).toEqual(drawn);
        const walked = new Map<number, { spawn: number; cells: string[]; skip: boolean }>();
        for (let n = 0; n < 200_000 && g.view().phase === 'combat'; n++) {
          g.advanceTicks(1);
          for (const e of g.debugCombat()?.enemies ?? []) {
            let r = walked.get(e.spawnId);
            if (!r) { r = { spawn: e.spawnIndex ?? 0, cells: [], skip: false }; walked.set(e.spawnId, r); }
            if (e.boss?.leap) r.skip = true; // 균열 도약은 길을 건너뛴다
            const k = key(e.cell);
            if (r.cells.at(-1) !== k) r.cells.push(k);
          }
        }
        for (const r of walked.values()) {
          if (r.skip || r.cells.length < 2) continue;
          const p = drawn[r.spawn]!;
          const start = p.indexOf(r.cells[0]!);
          if (start < 0) continue; // 보스가 길 밖 칸에 소환한 적
          expect(r.cells).toEqual(p.slice(start, start + r.cells.length));
          checkedEnemies++;
        }
      }
      expect(checkedEnemies).toBeGreaterThan(20);
    }, 120_000);
  }
});

/** 2-9(입구 2개)에서 손패에 방벽 C01 1장, 보급 넉넉히 */
function prepWithWall(stage = '2-9', structures: StructureState[] = []) {
  const c = contentForStage(content, stage);
  const s = DeckFortressGame.create(c, 1, DECKS[stage]!, { skipDeckRules: true }).debugState();
  s.structures = structures;
  s.entitySeq = 100;
  s.cards.push({ instanceId: 'card-900', cardId: 'C01' }, { instanceId: 'card-901', cardId: 'C01' });
  s.zones.hand.push('card-900', 'card-901');
  s.supply = 12;
  s.openingMulliganUsed = true;
  return { c, g: DeckFortressGame.restore(c, makeSave(c, 'PrepCheckpoint', s, [], [])) };
}
const pathsOf = (v: Pick<GameView, 'path' | 'paths'>) => v.paths ?? [v.path];

describe('VIS-09 경로: 설치·취소·철거 뒤 일치', () => {
  it('후보 미리보기 paths = 설치 뒤 view.paths, 취소(undo)하면 처음 경로로 정확히 돌아감', () => {
    const { c, g } = prepWithWall();
    const before = pathsOf(g.view());
    // 첫 입구 길 위의 칸 중 설치 가능한 칸(길이 바뀌는 곳)을 찾는다
    const cell = before[0]!.slice(2, -2).find((x) => { const p = g.preview('card-900', x, 0); return p.valid && JSON.stringify(pathsOf(p)) !== JSON.stringify(before); })!;
    expect(cell).toBeDefined();
    const pv = g.preview('card-900', cell, 0);
    expect(g.execute({ kind: 'playCard', commandId: 'p1', cardInstanceId: 'card-900', cell }).ok).toBe(true);
    const after = g.view();
    expect(pathsOf(after)).toEqual(pathsOf(pv));
    expectValidPaths(c, g.debugState(), after);
    expect(g.execute({ kind: 'undo', commandId: 'u1' }).ok).toBe(true);
    expect(pathsOf(g.view())).toEqual(before);
  });

  it('철거하면 그 건물이 없던 경로와 같다(저장·불러오기 뒤에도)', () => {
    const { c, g } = prepWithWall();
    const before = pathsOf(g.view());
    const cell = before[0]!.slice(2, -2).find((x) => { const p = g.preview('card-900', x, 0); return p.valid && JSON.stringify(pathsOf(p)) !== JSON.stringify(before); })!;
    g.execute({ kind: 'playCard', commandId: 'p1', cardInstanceId: 'card-900', cell });
    // 다음 준비 단계로 넘어간 것처럼: 지어진 건물을 앞 웨이브 건물로 두고 다시 연다
    const s = g.debugState();
    for (const st of s.structures) st.placedWave = 0;
    const r = DeckFortressGame.restore(c, makeSave(c, 'PrepCheckpoint', s, [], []));
    const built = r.debugState().structures.find((st) => key(st.anchor) === key(cell))!;
    expect(pathsOf(r.view())).not.toEqual(before);
    const res = r.execute({ kind: 'demolish', commandId: 'd1', entityId: built.entityId });
    expect(res.ok).toBe(true);
    expect(pathsOf(r.view())).toEqual(before);
    expectValidPaths(c, r.debugState(), r.view());
    const again = DeckFortressGame.restore(c, r.snapshot());
    expect(pathsOf(again.view())).toEqual(before);
  });

});

describe('VIS-09 경로: 좁은 길·합류(시험 맵)', () => {
  /** 12×8, 가운데 x=5..6 벽에 1칸 틈(y=3) — 두 입구 길이 틈 앞에서 합류 */
  function narrow(): Content {
    const raw = clone(RAW_DEFAULT_CONTENT) as RawContent;
    const obstacles: Cell[] = [];
    for (let y = 0; y < 8; y++) if (y !== 3) obstacles.push([5, y], [6, y]);
    (raw.maps as unknown[]).push({ id: 'TN', name: '좁은 길', width: 12, height: 8, spawns: [[0, 0], [0, 7]], core: [11, 3], obstacles });
    (raw.stages as { testStages: unknown[] }).testStages.push({ id: 'T-N', name: '시험', mapId: 'TN', deckRule: 'prototype', waves: [{ groups: [['E01', 3, 0.6, 0], ['E01', 3, 0.6, 1]] }] });
    return contentForStage(loadContent(raw), 'T-N');
  }
  it('두 길이 1칸 틈에서 합류하고, 틈을 막는 설치는 두 입구 모두 끊겨 거부', () => {
    const c = narrow();
    const s = DeckFortressGame.create(c, 1, c.starterDeck, {}).debugState();
    s.cards.push({ instanceId: 'card-900', cardId: 'C01' });
    s.zones.hand.push('card-900');
    s.supply = 12; s.openingMulliganUsed = true;
    const g = DeckFortressGame.restore(c, makeSave(c, 'PrepCheckpoint', s, [], []));
    const v = g.view();
    expectValidPaths(c, g.debugState(), v);
    for (const p of pathsOf(v)) expect(p.map(key)).toContain('5,3');
    expect(g.preview('card-900', [5, 3], 0)).toMatchObject({ valid: false });
    const gate = g.preview('card-900', [4, 3], 0);
    expect(gate).toMatchObject({ valid: false, reason: 'BLOCKS_PATH', blockedSpawn: [0, 1] });
    // 틈 앞 한 칸 옆(4,2)은 둘러 갈 수 있어 허용, 새 경로도 둘 다 틈을 지난다
    const side = g.preview('card-900', [4, 2], 0);
    expect(side.valid).toBe(true);
    for (const p of pathsOf(side)) expect(p.map(key)).toContain('5,3');
  });
});
