import { describe, expect, it } from 'vitest';
import type { Cell } from '../src/core/api';
import { arrange, cid, content, findInHand, gameFromState, instancesOf, newGame, play } from './helpers';

/** 손패: 방벽3, ㄴ자, 화살탑 / 보급 지정 */
const buildGame = (supply = 12) =>
  gameFromState((s) => {
    arrange(s, { hand: [...instancesOf(s, 'C01'), instancesOf(s, 'C02')[0]!, instancesOf(s, 'C03')[0]!] });
    s.supply = supply;
    s.openingMulliganUsed = true; // R-04: 명령 후 교체 불가는 undo로도 되살아나지 않으므로 처음부터 사용 처리
  });

describe('배치 거절(QA-011·012)', () => {
  const cases: [string, Cell, string][] = [
    ['입구', [0, 3], 'ON_SPAWN'],
    ['기지', [11, 3], 'ON_CORE'],
    ['보드 밖', [12, 0], 'OUT_OF_BOUNDS'],
    ['보드 밖(음수)', [-1, 2], 'OUT_OF_BOUNDS'],
  ];
  for (const [label, cell, reason] of cases) {
    it(`QA-011 ${label} → ${reason}, 소비 없음`, () => {
      const g = buildGame();
      const before = g.debugState();
      expect(g.preview(findInHand(g, 'C01')!, cell)).toMatchObject({ valid: false, reason });
      expect(play(g, findInHand(g, 'C01')!, cell)).toEqual({ ok: false, reason });
      expect(g.debugState()).toEqual(before);
    });
  }

  it('QA-011 점유 칸 → occupied', () => {
    const g = buildGame();
    expect(play(g, findInHand(g, 'C01')!, [5, 5]).ok).toBe(true);
    const before = g.debugState();
    expect(play(g, findInHand(g, 'C03')!, [5, 5])).toEqual({ ok: false, reason: 'OCCUPIED' });
    expect(g.debugState()).toEqual(before);
  });

  it('ㄴ자가 보드 끝에 걸치면 out_of_board', () => {
    const g = buildGame();
    expect(play(g, findInHand(g, 'C02')!, [11, 7])).toEqual({ ok: false, reason: 'OUT_OF_BOUNDS' });
  });

  it('QA-012 입구 주변 마지막 통행 칸 차단 → 빨간 미리보기, 전장·카드·보급 불변', () => {
    const g = buildGame();
    for (const cell of [[1, 3], [0, 2]] as Cell[]) expect(play(g, findInHand(g, 'C01')!, cell).ok).toBe(true);
    const before = g.debugState();
    const p = g.preview(findInHand(g, 'C01')!, [0, 4]);
    expect(p).toMatchObject({ valid: false, reason: 'BLOCKS_PATH', cells: [[0, 4]] });
    expect(play(g, findInHand(g, 'C01')!, [0, 4])).toEqual({ ok: false, reason: 'BLOCKS_PATH' });
    expect(g.debugState()).toEqual(before);
  });

  it('보급 부족·건설 단계 아님', () => {
    const g = buildGame(1);
    expect(play(g, findInHand(g, 'C03')!, [4, 4])).toEqual({ ok: false, reason: 'NO_SUPPLY' });
  });
});

describe('ㄴ자 회전 배치(QA-013)', () => {
  it('회전마다 미리보기 면적과 실제 설치 면적 일치', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const g = buildGame();
      const l = findInHand(g, 'C02')!;
      const p = g.preview(l, [5, 5], rot);
      expect(p.valid).toBe(true);
      const r = play(g, l, [5, 5], { rotation: rot });
      expect(r.ok).toBe(true);
      expect(g.view().structures[0]!.cells).toEqual(p.cells);
    }
  });
});

describe('명령 트랜잭션', () => {
  it('QA-014 같은 commandId 두 번 → 한 번만 적용', () => {
    const g = buildGame();
    const cmd = { kind: 'playCard' as const, commandId: 'double-tap', cardInstanceId: findInHand(g, 'C01')!, cell: [4, 4] as Cell };
    expect(g.execute(cmd).ok).toBe(true);
    expect(g.execute(cmd)).toEqual({ ok: false, reason: 'DUPLICATE_COMMAND' });
    expect(g.view().structures).toHaveLength(1);
    expect(g.view().supply).toBe(11);
  });

  it('QA-015 여러 번 설치 후 순차 실행 취소: 모든 중간 상태·원상태 일치', () => {
    const g = buildGame();
    const states = [g.debugState()];
    const moves: [string, Cell][] = [['C01', [3, 3]], ['C02', [5, 2]], ['C03', [4, 5]], ['C01', [8, 1]]];
    for (const [cardId, cell] of moves) {
      expect(play(g, findInHand(g, cardId)!, cell).ok).toBe(true);
      states.push(g.debugState());
    }
    for (let i = states.length - 2; i >= 0; i--) {
      expect(g.execute({ kind: 'undo', commandId: cid() }).ok).toBe(true);
      expect(g.debugState()).toEqual(states[i]);
    }
    expect(g.execute({ kind: 'undo', commandId: cid() })).toEqual({ ok: false, reason: 'NOTHING_TO_UNDO' });
    expect(g.view().canUndo).toBe(false);
  });

  it('QA-016 이번 준비에서 지은 건물 철거 → 실행 취소 안내, 환급·카드 반환 없음', () => {
    const g = buildGame();
    play(g, findInHand(g, 'C03')!, [4, 4]);
    const before = g.debugState();
    const id = g.view().structures[0]!.entityId;
    expect(g.execute({ kind: 'demolish', commandId: cid(), entityId: id })).toEqual({ ok: false, reason: 'USE_UNDO_INSTEAD' });
    expect(g.debugState()).toEqual(before);
  });

  it('QA-017 이전 웨이브 박격포 철거: floor(4×0.5)=2 지급, 카드 미반환, 상한 12', () => {
    const mk = (supply: number) =>
      gameFromState((s) => {
        s.wave = 2;
        s.preparedWave = 2;
        s.supply = supply;
        s.structures.push({ entityId: 'tower-001', cardId: 'C05', anchor: [5, 1], rotation: 0, cells: [[5, 1]], level: 1, originalBuildCost: 4, placedWave: 1 });
      });
    const g = mk(5);
    const zonesBefore = g.debugState().zones;
    const r = g.execute({ kind: 'demolish', commandId: cid(), entityId: 'tower-001' });
    expect(r.ok && r.events[0]).toMatchObject({ type: 'structureDemolished', refund: 2, supply: 7 });
    expect(g.debugState().zones).toEqual(zonesBefore);
    expect(g.view().structures).toHaveLength(0);
    const capped = mk(11);
    capped.execute({ kind: 'demolish', commandId: cid(), entityId: 'tower-001' });
    expect(capped.view().supply).toBe(12);
    // 철거도 실행 취소로 복구
    expect(capped.execute({ kind: 'undo', commandId: cid() }).ok).toBe(true);
    expect(capped.view()).toMatchObject({ supply: 11, structures: [{ entityId: 'tower-001' }] });
  });

  it('QA-019 모든 카드가 비싸거나 대상 없음 → 손패 전부 사용 불가, 전투 시작은 가능', () => {
    const g = gameFromState((s) => {
      arrange(s, { hand: [instancesOf(s, 'C05')[0]!, instancesOf(s, 'C07')[0]!] });
      s.supply = 1;
    });
    expect(g.view().hand.map((h) => h.reason)).toEqual(['NO_SUPPLY', 'NO_SUPPLY']);
    const full = gameFromState((s) => arrange(s, { hand: [instancesOf(s, 'C07')[0]!] }));
    expect(full.view().hand[0]).toMatchObject({ playable: false, reason: 'CORE_FULL_HP' });
    expect(g.execute({ kind: 'startCombat', commandId: cid() }).ok).toBe(true);
  });

  it('수리: 체력 4 회복, 최대 초과 불가', () => {
    const g = gameFromState((s) => {
      arrange(s, { hand: [instancesOf(s, 'C07')[0]!] });
      s.coreHp = 18;
    });
    expect(play(g, findInHand(g, 'C07')!).ok).toBe(true);
    expect(g.view()).toMatchObject({ coreHp: 20, supply: 4 });
  });

  it('QA-021 실행 취소·철거 후 경로 = 미리보기 경로', () => {
    const g = buildGame();
    const wall = findInHand(g, 'C01')!;
    const p = g.preview(wall, [5, 3]);
    play(g, wall, [5, 3]);
    expect(g.view().path).toEqual(p.path);
    const plain = newGame(1).view().path;
    g.execute({ kind: 'undo', commandId: cid() });
    expect(g.view().path).toEqual(plain);
  });

  it('QA-027 전투·일시정지 중 카드/철거/취소 입력은 변경 불가', () => {
    const g = buildGame();
    play(g, findInHand(g, 'C03')!, [4, 4]);
    const card = findInHand(g, 'C01')!;
    expect(g.execute({ kind: 'startCombat', commandId: cid() }).ok).toBe(true);
    for (const paused of [false, true]) {
      g.setPaused(paused);
      const before = JSON.stringify(g.view());
      for (const cmd of [
        { kind: 'playCard' as const, commandId: cid(), cardInstanceId: card, cell: [6, 6] as Cell },
        { kind: 'demolish' as const, commandId: cid(), entityId: 'tower-001' },
        { kind: 'undo' as const, commandId: cid() },
        { kind: 'startCombat' as const, commandId: cid() },
      ]) expect(g.execute(cmd)).toEqual({ ok: false, reason: 'NOT_PREP' });
      expect(JSON.stringify(g.view())).toBe(before);
    }
  });

  it('보급 이월: 웨이브 3 남은 5 → 웨이브 4 시작 10 (QA-018 일부)', async () => {
    const { prepStart } = await import('../src/core/deck');
    const s = newGame(1).debugState();
    s.wave = 4;
    s.preparedWave = 3;
    s.supply = 5;
    s.zones.discard.push(...s.zones.hand);
    s.zones.hand = [];
    prepStart(content, s);
    expect(s.supply).toBe(10);
    expect(prepStart(content, s)).toBeNull(); // 같은 웨이브 재실행 시 재지급 없음
    expect(s.supply).toBe(10);
  });
});
