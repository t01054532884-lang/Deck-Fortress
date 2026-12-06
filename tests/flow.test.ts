import { describe, expect, it } from 'vitest';
import type { Cell, DomainEvent, SaveData } from '../src/core/api';
import { gameFactory, SaveError } from '../src/core';
import { DeckFortressGame } from '../src/core/game';
import { checkZoneInvariants } from '../src/core/state';
import { cid, content, gameFromState, handOf, play, cardOf } from './helpers';

const CANDIDATES: Cell[] = [[3, 2], [5, 4], [7, 2], [9, 4], [2, 4], [4, 2], [6, 4], [8, 2], [10, 4], [3, 4], [5, 2], [7, 4], [9, 2]];

/** 간단한 봇: 손패의 타워·방벽을 경로 옆 후보 칸에 놓는다(결정적). */
function autoBuild(g: DeckFortressGame): void {
  for (const h of g.view().hand) {
    if (!h.playable) continue;
    const def = content.cards.get(h.cardId)!;
    if (def.kind !== 'tower' && def.kind !== 'construction') continue;
    const cell = CANDIDATES.find((c) => g.preview(h.instanceId, c).valid);
    if (cell) play(g, h.instanceId, cell);
  }
}

const finalOf = (g: DeckFortressGame) => ({ view: g.view(), state: g.debugState() });

describe('웨이브 1 헤드리스 완주', () => {
  it('처음부터 끝까지: 준비 → 전투 → 승리 → 웨이브 2 준비', () => {
    const g = gameFactory.newGame(2026) as DeckFortressGame;
    expect(g.view()).toMatchObject({ wave: 1, totalWaves: 8, phase: 'prep', supply: 6, coreHp: 20 });
    expect(g.view().nextWave).toEqual(content.waves[0]!.groups.map((x) => ({ enemyId: x.enemyId, count: x.count })));
    autoBuild(g);
    expect(g.view().structures.length).toBeGreaterThan(0);
    const start = g.execute({ kind: 'startCombat', commandId: cid() });
    expect(start.ok).toBe(true);
    expect(g.view().hand).toEqual([]);
    const events = g.runUntilCombatEnds();
    const count = (t: string) => events.filter((e) => e.type === t).length;
    expect(count('enemySpawned')).toBe(content.waves[0]!.count);
    expect(count('enemyKilled') + count('enemyLeaked')).toBe(content.waves[0]!.count);
    expect(events.find((e) => e.type === 'waveWon')).toBeTruthy();
    const v = g.view();
    expect(v).toMatchObject({ wave: 2, phase: 'prep' });
    expect(v.coreHp).toBe(20 - count('enemyLeaked'));
    expect(v.hand).toHaveLength(5);
    expect(v.enemies).toEqual([]);
    expect(checkZoneInvariants(g.debugState())).toEqual([]);
    // 웨이브 2 보급 = 이월(≤3) + 6
    expect(v.supply).toBeGreaterThanOrEqual(6);
    expect(v.supply).toBeLessThanOrEqual(9);
  });

  it('8웨이브 전체 데이터로 끝까지 돌아간다(승리 또는 패배로 종료)', () => {
    const g = gameFactory.newGame(9) as DeckFortressGame;
    for (let guard = 0; guard < 20 && (g.view().phase === 'prep'); guard++) {
      autoBuild(g);
      expect(g.execute({ kind: 'startCombat', commandId: cid() }).ok).toBe(true);
      g.runUntilCombatEnds();
      expect(checkZoneInvariants(g.debugState())).toEqual([]);
    }
    expect(['encounterWon', 'defeat']).toContain(g.view().phase);
  });
});

describe('저장·복원', () => {
  it('저장→복원 후 같은 결과(준비 스냅샷·전투 시작 체크포인트 모두)', () => {
    const g = gameFactory.newGame(77) as DeckFortressGame;
    autoBuild(g);
    const prepSave = JSON.parse(JSON.stringify(g.snapshot())) as SaveData;
    g.execute({ kind: 'startCombat', commandId: 'start-1' });
    const checkpoint = JSON.parse(JSON.stringify(g.snapshot())) as SaveData;
    const evA = g.runUntilCombatEnds();
    const a = finalOf(g);

    const fromCheckpoint = gameFactory.restore(checkpoint) as DeckFortressGame;
    expect(fromCheckpoint.view().phase).toBe('paused');
    fromCheckpoint.setPaused(false);
    const evB = fromCheckpoint.runUntilCombatEnds();
    expect(finalOf(fromCheckpoint)).toEqual(a);
    expect(evB).toEqual(evA);

    const fromPrep = gameFactory.restore(prepSave) as DeckFortressGame;
    fromPrep.execute({ kind: 'startCombat', commandId: 'start-1' });
    const evC = fromPrep.runUntilCombatEnds();
    expect(finalOf(fromPrep)).toEqual(a);
    expect(evC).toEqual(evA);
  });

  it('QA-030 1배속과 2배속(같은 seed·배치) 결과 일치', () => {
    const run = (speed: 1 | 2) => {
      const g = gameFactory.newGame(5) as DeckFortressGame;
      autoBuild(g);
      g.execute({ kind: 'startCombat', commandId: cid() });
      const events: DomainEvent[] = [];
      for (let f = 0; f < 100000 && g.view().phase === 'combat'; f++) events.push(...g.advance(1 / 60, speed));
      return { events, state: g.debugState() };
    };
    const one = run(1);
    const two = run(2);
    expect(two.state).toEqual(one.state);
    expect(two.events).toEqual(one.events);
  });

  it('일시정지 중 advance는 시뮬레이션을 진행하지 않는다', () => {
    const g = gameFactory.newGame(5) as DeckFortressGame;
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.advance(0.25, 2);
    g.setPaused(true);
    const before = JSON.stringify(g.view());
    expect(g.advance(0.25, 2)).toEqual([]);
    expect(JSON.stringify(g.view())).toBe(before.replace('"phase":"combat"', '"phase":"paused"'));
  });

  it('QA-031 보급 지급 직후 재시작 → 보급·손패 중복 지급 없음', () => {
    const g = gameFactory.newGame(31);
    const save = JSON.parse(JSON.stringify(g.snapshot())) as SaveData;
    const r1 = gameFactory.restore(save);
    const r2 = gameFactory.restore(JSON.parse(JSON.stringify(r1.snapshot())) as SaveData);
    for (const r of [r1, r2]) {
      expect(r.view().supply).toBe(6);
      expect(r.view().hand).toEqual(g.view().hand);
      expect(r.view().pileCounts).toEqual({ draw: 7, discard: 0, pending: 0 });
    }
  });

  it('QA-032 준비에서 설치 후 재시작 → 같은 전장·더미·보급·취소 기록', () => {
    const g = gameFactory.newGame(32) as DeckFortressGame;
    autoBuild(g);
    const r = gameFactory.restore(JSON.parse(JSON.stringify(g.snapshot())) as SaveData) as DeckFortressGame;
    expect(r.view()).toEqual(g.view());
    expect(r.debugState()).toEqual(g.debugState());
    // 취소 기록도 같은 결과
    while (g.view().canUndo) {
      expect(g.execute({ kind: 'undo', commandId: cid() }).ok).toBe(true);
      expect(r.execute({ kind: 'undo', commandId: cid() }).ok).toBe(true);
      expect(r.debugState()).toEqual(g.debugState());
    }
  });

  it('QA-033 전투 도중 종료 → 같은 웨이브 시작 체크포인트, 준비 재지급 없음', () => {
    const g = gameFactory.newGame(33) as DeckFortressGame;
    autoBuild(g);
    const supplyAtStart = g.view().supply;
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.advanceTicks(200);
    expect(g.view().enemies.length).toBeGreaterThan(0);
    const r = gameFactory.restore(JSON.parse(JSON.stringify(g.snapshot())) as SaveData);
    expect(r.view()).toMatchObject({ wave: 1, phase: 'paused', supply: supplyAtStart, hand: [], enemies: [], coreHp: 20 });
    expect(r.view().structures).toEqual(g.view().structures);
    expect(r.view().pileCounts).toEqual(g.view().pileCounts);
  });

  it('QA-018 웨이브 3에서 보급 5 남기고 승리 → 웨이브 4 보급 10, 재개해도 10', () => {
    const g = gameFromState((s) => {
      s.wave = 3;
      s.preparedWave = 3;
      s.supply = 5;
    });
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.runUntilCombatEnds(); // 질주체 10마리 전부 누출 → 기지 10, 승리
    expect(g.view()).toMatchObject({ wave: 4, phase: 'prep', supply: 10, coreHp: 10 });
    const r = gameFactory.restore(JSON.parse(JSON.stringify(g.snapshot())) as SaveData);
    expect(r.view()).toMatchObject({ wave: 4, supply: 10 });
    expect(r.view().hand).toEqual(g.view().hand);
  });

  it('QA-029 패배 시 성공 보상·다음 준비 없음', () => {
    const g = gameFromState((s) => {
      s.coreHp = 3;
    });
    g.execute({ kind: 'startCombat', commandId: cid() });
    const ev = g.runUntilCombatEnds();
    expect(g.view().phase).toBe('defeat');
    expect(ev.some((e) => e.type === 'waveWon' || e.type === 'prepStarted')).toBe(false);
    expect(g.view().coreHp).toBeLessThanOrEqual(0);
    expect(g.advance(1, 1)).toEqual([]);
  });

  describe('QA-034 손상된 저장', () => {
    const good = () => JSON.stringify(gameFactory.newGame(34).snapshot());
    const code = (fn: () => unknown) => {
      try { fn(); } catch (e) { return e instanceof SaveError ? e.code : 'other'; }
      return 'none';
    };
    it('내용 일부 변조 → checksum', () => {
      const t = good().replace('"supply":6', '"supply":9');
      expect(code(() => gameFactory.restore(JSON.parse(t) as SaveData))).toBe('checksum');
    });
    it('잘린 파일 → malformed', () => {
      const t = good();
      expect(code(() => DeckFortressGame.restore(content, t.slice(0, t.length / 2)))).toBe('malformed');
    });
    it('스키마·콘텐츠 버전 불일치', () => {
      const s = JSON.parse(good()) as Record<string, unknown>;
      expect(code(() => gameFactory.restore({ ...s, schemaVersion: 99 } as SaveData))).toBe('schema_version');
      expect(code(() => gameFactory.restore({ ...s, contentVersion: 'old' } as SaveData))).toBe('content_version');
    });
    it('정상 저장은 통과', () => {
      expect(code(() => gameFactory.restore(JSON.parse(good()) as SaveData))).toBe('none');
    });
  });
});

it('카드 인스턴스는 전 과정에서 한 더미에만 있다(무작위 seed 50개, 웨이브 3까지)', () => {
  for (let seed = 100; seed < 150; seed++) {
    const g = gameFactory.newGame(seed) as DeckFortressGame;
    for (let w = 0; w < 3 && g.view().phase === 'prep'; w++) {
      autoBuild(g);
      const h = handOf(g);
      if (h.length && content.cards.get(cardOf(g, h[0]!))!.id === 'C08' && h[1]) play(g, h[0]!, undefined, { targetCardInstanceId: h[1] });
      expect(checkZoneInvariants(g.debugState())).toEqual([]);
      g.execute({ kind: 'startCombat', commandId: cid() });
      g.runUntilCombatEnds();
      expect(checkZoneInvariants(g.debugState())).toEqual([]);
    }
  }
}, 60_000); // 무거운 테스트: 전체 테스트 부하에서 기본 5초에 걸리지 않게
