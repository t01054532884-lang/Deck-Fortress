import { describe, expect, it } from 'vitest';
import { gameFactory } from '../src/core';
import { instrumentGame, TelemetryRecorder } from '../src/core/telemetry';
import type { SaveData } from '../src/core/api';
import { content } from './helpers';

const ctx = { runId: 'run-test', build: '0.1.0+test', platform: 'headless', now: () => '2026-12-05T00:00:00+09:00' };

function playWave1() {
  const log = new TelemetryRecorder(content, ctx);
  const g = instrumentGame(gameFactory.newGame(2026), log, { seed: 2026, testerSlot: 'P1' });
  const tower = g.view().hand.find((h) => content.cards.get(h.cardId)!.kind === 'tower')!;
  g.execute({ kind: 'playCard', commandId: 'a', cardInstanceId: tower.instanceId, cell: [0, 3] }); // 입구 → 거절
  g.execute({ kind: 'playCard', commandId: 'b', cardInstanceId: tower.instanceId, cell: [4, 2] });
  g.execute({ kind: 'undo', commandId: 'c' });
  g.execute({ kind: 'playCard', commandId: 'd', cardInstanceId: tower.instanceId, cell: [4, 2] });
  g.execute({ kind: 'startCombat', commandId: 'e' });
  g.setPaused(true);
  g.setPaused(false);
  while (g.view().phase === 'combat') g.advance(0.1, 2);
  return { log, g, records: log.drain() };
}

describe('플레이테스트 로그(telemetry)', () => {
  it('웨이브 1 한 판의 이벤트 순서와 공통 필드', () => {
    const { records } = playWave1();
    const kinds = records.map((r) => r.event);
    expect(kinds.slice(0, 7)).toEqual(['run_start', 'prep_start', 'placement_rejected', 'card_play', 'undo', 'card_play', 'wave_start']);
    expect(kinds).toContain('tower_damage');
    expect(kinds).toContain('wave_end');
    expect(kinds.at(-1)).toBe('prep_start'); // 웨이브 2 준비
    for (const r of records) {
      expect(r).toMatchObject({ runId: 'run-test', build: '0.1.0+test', contentVersion: content.contentVersion, platform: 'headless', t: ctx.now() });
      expect(typeof r.wave).toBe('number');
    }
    // 개인정보 필드 없음
    expect(JSON.stringify(records)).not.toMatch(/email|name"|userId|device/i);
  });

  it('필드 내용: run_start·거절 사유·undo·wave_start·wave_end·tower_damage', () => {
    const { records } = playWave1();
    const one = (e: string) => records.find((r) => r.event === e)!;
    expect(one('run_start')).toMatchObject({ seed: 2026, deckId: 'starter-default', maxWave: 8, testerSlot: 'P1' });
    expect((one('run_start').deckCards as unknown[]).length).toBe(8);
    expect(one('prep_start')).toMatchObject({ supply: 6, carry: 0, hasAttackInHand: true, simTick: null });
    expect(one('placement_rejected')).toMatchObject({ reason: 'ON_SPAWN', source: 'commit', cell: [0, 3] });
    expect(one('undo')).toMatchObject({ undoneCommandKind: 'playCard' });
    expect(one('card_play')).toMatchObject({ cell: [4, 2], supplyBefore: 6, pathLengthAfter: 11 });
    expect(one('wave_start')).toMatchObject({ pathLength: 11, simTick: 0 });
    const end = one('wave_end');
    expect(end.result).toBe('won');
    expect(end.pauseCount).toBe(1);
    const usage = end.speedUsage as Record<string, number>;
    expect(usage['1']).toBe(0);
    expect(usage['2']).toBe(end.durationTicks);
    const td = records.filter((r) => r.event === 'tower_damage');
    expect(td).toHaveLength(1);
    expect(Number(td[0]!.effectiveDamage)).toBeGreaterThan(0);
    // 유효 피해 합 + 누출 적 남은 체력 ≈ 적 총 체력(8×32)과 모순 없음
    expect(Number(td[0]!.effectiveDamage)).toBeLessThanOrEqual(content.waves[0]!.count * content.enemies.get('E01')!.hp);
    const leaks = records.filter((r) => r.event === 'enemy_leak');
    expect(leaks.length).toBe(end.leaks);
    for (const l of leaks) expect(l.wave).toBe(1);
  });

  it('패배하면 wave_end(lost) 뒤 encounter_end(lost)', () => {
    const log = new TelemetryRecorder(content, ctx);
    const g = instrumentGame(gameFactory.newGame(1), log, { seed: 1 });
    // 아무것도 안 짓고 웨이브를 반복 → 언젠가 패배
    for (let i = 0; i < 8 && g.view().phase === 'prep'; i++) {
      g.execute({ kind: 'startCombat', commandId: `s${i}` });
      while (g.view().phase === 'combat') g.advanceTicks(50);
    }
    const r = log.drain();
    expect(g.view().phase).toBe('defeat');
    expect(r.at(-2)).toMatchObject({ event: 'wave_end', result: 'lost' });
    expect(r.at(-1)).toMatchObject({ event: 'encounter_end', result: 'lost', reachedWave: g.view().wave });
    expect(r.at(-1)!.totalLeaks).toBe(r.filter((x) => x.event === 'enemy_leak').length);
  });

  it('재개는 resume_from_checkpoint, JSON Lines 직렬화', () => {
    const g0 = gameFactory.newGame(5);
    g0.execute({ kind: 'startCombat', commandId: 'x' });
    const save = JSON.parse(JSON.stringify(g0.snapshot())) as SaveData;
    const log = new TelemetryRecorder(content, ctx);
    instrumentGame(gameFactory.restore(save), log, { seed: 5, resumedFrom: save });
    const r = log.drain();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ event: 'resume_from_checkpoint', checkpointType: 'CombatStart', wave: 1 });
    const text = TelemetryRecorder.toJsonl([...r, ...r]);
    expect(text.split('\n')).toHaveLength(3);
    expect(JSON.parse(text.split('\n')[0]!)).toEqual(r[0]);
  });
});

describe('instrumentGame 래퍼의 선택 메서드 전달', () => {
  it('tutorialInput·summary·undoStepsToRemove가 내부 게임과 같은 결과', async () => {
    const { createGameFactory } = await import('../src/core/game');
    const f = createGameFactory(content, { tutorial: true });
    const g = instrumentGame(f.newGame(2026), new TelemetryRecorder(content, ctx), { seed: 2026 });
    const t0 = g.view().tutorial!;
    expect(t0.step).toBe('selectCard');
    expect(t0.popups[0]!.dismissible).toBe(false); // 첫 단계는 닫을 수 없음(의도)
    const card = t0.highlight.cardInstanceIds[0]!;
    g.tutorialInput({ kind: 'cardSelected', cardInstanceId: card });
    expect(g.view().tutorial!.step).toBe('selectCell');
    expect(g.inner.view().tutorial).toEqual(g.view().tutorial);
    g.execute({ kind: 'playCard', commandId: 'w1', cardInstanceId: card, cell: [4, 2] });
    const id = g.view().structures[0]!.entityId;
    expect(g.undoStepsToRemove(id)).toBe(1);
    expect(g.summary()).toEqual(g.inner.summary());
    g.tutorialInput({ kind: 'skip' });
    expect(g.view().tutorial).toBeUndefined();
  });
});
