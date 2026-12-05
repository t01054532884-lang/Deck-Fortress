import { describe, expect, it } from 'vitest';
import { gameFactory } from '../src/core';
import { instrumentGame, TelemetryRecorder } from '../src/core/telemetry';
import type { Game, SaveData } from '../src/core/api';
import { content } from './helpers';

const CELLS: [number, number][] = [[3, 2], [5, 4], [7, 2], [9, 4], [2, 4], [4, 2], [6, 4], [8, 2]];
function build(g: Pick<Game, 'view' | 'preview' | 'execute'>, k: number) {
  for (const h of g.view().hand) {
    const d = content.cards.get(h.cardId)!;
    if (!h.playable || d.kind !== 'tower') continue;
    const c = CELLS.find((x) => g.preview(h.instanceId, x).valid);
    if (c) g.execute({ kind: 'playCard', commandId: `b${k}-${h.instanceId}`, cardInstanceId: h.instanceId, cell: c });
  }
}

describe('결과 화면 요약', () => {
  it('진행 중·패배 요약: 도달 웨이브·누출·타워 피해·덱이 텔레메트리와 일치', () => {
    const log = new TelemetryRecorder(content, { runId: 'r', build: 'b', platform: 'headless', now: () => '' });
    const g = instrumentGame(gameFactory.newGame(4, 'starter-dense'), log, { seed: 4, deckId: 'starter-dense' });
    const s0 = g.inner.summary();
    expect(s0).toMatchObject({ result: 'inProgress', reachedWave: 1, totalLeaks: 0, leaksPerWave: [], seed: 4, deck: { deckId: 'starter-dense' } });
    expect(s0.deck.cards.reduce((a, c) => a + c.count, 0)).toBe(12);
    for (let w = 0; w < 10 && g.view().phase === 'prep'; w++) {
      build(g, w);
      g.execute({ kind: 'startCombat', commandId: `s${w}` });
      while (g.view().phase === 'combat') g.advanceTicks(50);
    }
    const s = g.inner.summary();
    const rec = log.drain();
    const end = rec.find((r) => r.event === 'encounter_end')!;
    expect(s.result).toBe(end.result);
    expect(s.reachedWave).toBe(end.reachedWave);
    expect(s.totalLeaks).toBe(end.totalLeaks);
    for (let w = 1; w <= s.leaksPerWave.length; w++) expect(s.leaksPerWave[w - 1]).toBe(rec.find((r) => r.event === 'wave_end' && r.wave === w)!.leaks);
    const td = rec.filter((r) => r.event === 'tower_damage');
    const byTower = new Map<string, number>();
    for (const t of td) byTower.set(String(t.entityId), (byTower.get(String(t.entityId)) ?? 0) + Number(t.effectiveDamage));
    for (const t of s.towers) expect(t.damage).toBeCloseTo(byTower.get(t.entityId) ?? 0, 6);
    expect(s.byCard.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1, 9);
    expect(s.towers.map((t) => t.damage)).toEqual([...s.towers.map((t) => t.damage)].sort((a, b) => b - a));
    // 감속 기여는 서리탑 자신 제외
    for (const t of s.towers.filter((x) => x.cardId === 'C06')) expect(t.slowAssist).toBe(0);
    const assist = td.filter((t) => t.cardId !== 'C06').reduce((a, t) => a + Number(t.damageToSlowed), 0);
    expect(s.slowAssistTotal).toBeCloseTo(assist, 6);
  });

  it('저장·재개 뒤에도 같은 요약(전투 체크포인트는 그 웨이브 시작 시점)', () => {
    const g = gameFactory.newGame(9);
    build(g, 0);
    g.execute({ kind: 'startCombat', commandId: 's0' });
    g.runUntilCombatEnds();
    const before = g.summary();
    const r = gameFactory.restore(JSON.parse(JSON.stringify(g.snapshot())) as SaveData);
    expect(r.summary()).toEqual(before);
    expect(before.leaksPerWave).toHaveLength(1);
  });

  it('철거된 타워도 피해 기록이 남는다', () => {
    const g = gameFactory.newGame(9);
    build(g, 0);
    g.execute({ kind: 'startCombat', commandId: 's0' });
    g.runUntilCombatEnds();
    const t = g.summary().towers.find((x) => x.damage > 0)!;
    expect(g.execute({ kind: 'demolish', commandId: 'd', entityId: t.entityId }).ok).toBe(true);
    expect(g.summary().towers.find((x) => x.entityId === t.entityId)).toMatchObject({ demolished: true, damage: t.damage });
  });
});
