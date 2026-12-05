// 결과 화면 요약(기획서 13장 "결과": 성공/실패, 도달 웨이브, 적 누출, 타워별 유효 피해, 덱).
// 게임 상태의 누적 통계(DomainState.stats)에서 계산한다 — 저장·재개 뒤에도 같은 값. 텔레메트리 로그가 없어도 된다.
import type { DomainEvent, ResultSummary } from './api';
import type { Content } from '../content/types';
import { emptyStats, type DomainState, type RunStats } from './state';

/** 전투 이벤트를 통계에 반영(Game.advanceTicks가 틱마다 호출). */
export function accumulateStats(content: Content, s: DomainState, events: readonly DomainEvent[], from = 0): void {
  const st = (s.stats ??= emptyStats());
  for (let i = from; i < events.length; i++) {
    const e = events[i]!;
    if (e.type === 'enemyLeaked') {
      while (st.leaksPerWave.length < s.wave) st.leaksPerWave.push(0);
      st.leaksPerWave[s.wave - 1]! += 1;
    } else if (e.type === 'enemyKilled') {
      st.kills++;
    } else if (e.type === 'enemyHit') {
      const id = String(e.entityId);
      let t = st.towers[id];
      if (!t) {
        const cardId = s.structures.find((x) => x.entityId === id)?.cardId ?? '';
        t = st.towers[id] = { cardId, damage: 0, slowAssist: 0 };
      }
      const amount = Number(e.amount);
      t.damage += amount;
      // 감속 기여: 서리 감속이 걸린 적에게 감속을 거는 타워가 아닌 타워가 준 피해
      if (e.slowed && content.cards.get(t.cardId)?.tower?.slow === undefined) t.slowAssist += amount;
    }
  }
}

export function summarize(content: Content, s: DomainState): ResultSummary {
  const st: RunStats = s.stats ?? emptyStats();
  const result = s.phase === 'encounterWon' ? 'won' : s.phase === 'defeat' ? 'lost' : 'inProgress';
  // 치른 웨이브 수: 승리면 maxWave, 패배면 현재 웨이브, 진행 중이면 이미 끝난 웨이브까지
  const played = result === 'won' ? s.maxWave : result === 'lost' ? s.wave : s.phase === 'prep' ? s.wave - 1 : s.wave;
  const leaksPerWave = Array.from({ length: played }, (_, i) => st.leaksPerWave[i] ?? 0);
  const alive = new Set(s.structures.map((x) => x.entityId));
  const towers = Object.entries(st.towers)
    .map(([entityId, t]) => ({ entityId, cardId: t.cardId, damage: t.damage, slowAssist: t.slowAssist, demolished: !alive.has(entityId) }))
    .sort((a, b) => b.damage - a.damage || a.entityId.localeCompare(b.entityId));
  // 아직 한 번도 쏘지 않은 타워도 0으로 보여 준다
  for (const x of s.structures) {
    if (content.cards.get(x.cardId)?.kind === 'tower' && !st.towers[x.entityId]) towers.push({ entityId: x.entityId, cardId: x.cardId, damage: 0, slowAssist: 0, demolished: false });
  }
  const total = towers.reduce((a, t) => a + t.damage, 0);
  const byCardMap = new Map<string, { cardId: string; towers: number; damage: number; share: number; slowAssist: number }>();
  for (const t of towers) {
    const b = byCardMap.get(t.cardId) ?? { cardId: t.cardId, towers: 0, damage: 0, share: 0, slowAssist: 0 };
    b.towers++;
    b.damage += t.damage;
    b.slowAssist += t.slowAssist;
    byCardMap.set(t.cardId, b);
  }
  const byCard = [...byCardMap.values()].map((b) => ({ ...b, share: total ? b.damage / total : 0 })).sort((a, b) => b.damage - a.damage);
  const counts = new Map<string, number>();
  for (const c of s.cards) counts.set(c.cardId, (counts.get(c.cardId) ?? 0) + 1);
  return {
    result, reachedWave: s.wave, maxWave: s.maxWave, coreHp: s.coreHp, coreMaxHp: s.coreMaxHp,
    totalLeaks: leaksPerWave.reduce((a, b) => a + b, 0),
    leaksPerWave, totalKills: st.kills, towers, byCard,
    slowAssistTotal: towers.reduce((a, t) => a + t.slowAssist, 0),
    deck: { deckId: s.deckId ?? null, cards: [...counts].map(([cardId, count]) => ({ cardId, count })) },
    seed: s.seed,
  };
}
