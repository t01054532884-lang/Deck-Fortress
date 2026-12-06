// M2 1-F2: 프로필 v2(상점 명세 §7.3), v1 → v2 옮기기(진행 기록 유지 + M1 골드 소급 1번), 골드 지급(§1.1)
import { describe, expect, it } from 'vitest';
import { storyService as S, ProfileError } from '../src/core';
import type { ProfileData, ResultSummary } from '../src/core/api';
import { content } from './helpers';

const sum = (over: Partial<ResultSummary> = {}): ResultSummary => ({
  result: 'won', reachedWave: 8, maxWave: 8, coreHp: 20, coreMaxHp: 20, totalLeaks: 0, leaksPerWave: [], totalKills: 0, towers: [], byCard: [], slowAssistTotal: 0, deck: { deckId: null, cards: [] }, seed: 1, ...over,
});
const gold = content.economy!.gold;
const R1 = content.regions[0]!.stageIds;

/** M1 시절 v1 프로필(1-1~1-9 클리어, 별·고른 덱·덱 칸 12 포함) — v1 칸만 */
function m1Profile(): Record<string, unknown> {
  let p = S.newProfile();
  for (const id of R1) p = S.completeStage(p, id, sum({ coreHp: id === '1-3' ? 5 : 20, totalLeaks: id === '1-4' ? 2 : 0 })).profile;
  p = S.setDeck(p, 1, [{ cardId: 'C01', count: 2 }, { cardId: 'C03', count: 2 }]);
  p = S.renameDeck(p, 1, '내 미로');
  const { collection, decks, activeDeck, deckSlots, stages, tutorialDone } = p;
  return { schemaVersion: 1, collection, decks, activeDeck, deckSlots, stages, tutorialDone };
}
/** v1 체크섬 붙인 저장 텍스트(M1 serializeProfile과 같은 방식) */
function v1Text(body: Record<string, unknown>): string {
  let h = 0x811c9dc5;
  const t = JSON.stringify(body);
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return JSON.stringify({ ...body, checksum: (h >>> 0).toString(16).padStart(8, '0') });
}

describe('프로필 v2', () => {
  it('새 프로필: v2 칸(골드 0, gems 0, M4 자리 빈 값), 소급할 기록 없음', () => {
    const p = S.newProfile();
    expect(p).toMatchObject({ schemaVersion: 2, wallet: { gold: 0, gems: 0 }, shards: 0, enhance: {}, pack: { opened: 0, pityHero: 0, pityLegend: 0 }, purchases: [], adFree: false, flags: { m1GoldBackfill: true } });
    expect(S.parseProfile(S.serializeProfile(p))).toEqual(p);
  });
  it('v1 → v2: 컬렉션·덱·덱 칸·클리어·별·튜토리얼 기록이 그대로, M1 골드 소급 = 100×8 + 300', () => {
    const v1 = m1Profile();
    const p = S.parseProfile(v1Text(v1));
    expect(p.schemaVersion).toBe(2);
    for (const k of ['collection', 'decks', 'activeDeck', 'deckSlots', 'stages', 'tutorialDone'] as const) expect(p[k], k).toEqual(v1[k]);
    expect(p.deckSlots).toBe(12);
    expect(p.decks[1]).toEqual({ name: '내 미로', cards: [{ cardId: 'C01', count: 2 }, { cardId: 'C03', count: 2 }] });
    expect(p.stages['1-3']!.bestStars).toBe(2);
    expect(p.wallet!.gold).toBe(gold.firstClear * 8 + gold.firstClearBoss);
    expect(p.wallet!.gold).toBe(1100);
    expect(p.flags!.m1GoldBackfill).toBe(true);
    // 해금도 그대로: 2-1 열림
    expect(S.listRegions(p)[1]!.stages[0]!.unlocked).toBe(true);
  });
  it('소급은 1번만: v2로 저장 → 다시 읽어도 골드 그대로, 같은 스테이지를 또 깨도 첫 클리어 골드 없음', () => {
    const p = S.parseProfile(v1Text(m1Profile()));
    const again = S.parseProfile(S.serializeProfile(S.parseProfile(S.serializeProfile(p))));
    expect(again.wallet!.gold).toBe(1100);
    const c = S.completeStage(again, '1-1', sum({ coreHp: 20, totalLeaks: 0 }));
    expect(c.gold!.firstClear).toBe(0);
  });
  it('일부만 깬 v1(1-1~1-3)은 300, 아무것도 안 깬 v1은 0', () => {
    const v1 = m1Profile();
    const stages = v1.stages as Record<string, unknown>;
    expect(S.parseProfile({ ...v1, stages: { '1-1': stages['1-1'], '1-2': stages['1-2'], '1-3': stages['1-3'] } }).wallet!.gold).toBe(300);
    expect(S.parseProfile({ ...v1, stages: {} }).wallet!.gold).toBe(0);
  });
  it('손상 v1은 옮기지 않고 오류(조용히 새로 만들지 않음), v2 칸이 깨져도 오류', () => {
    const text = v1Text(m1Profile());
    expect(() => S.parseProfile(text.replace('"deckSlots":12', '"deckSlots":13'))).toThrow(ProfileError);
    const p = S.newProfile();
    const bad = (over: Partial<ProfileData>) => { try { S.parseProfile({ ...p, ...over }); return 'ok'; } catch (e) { return (e as ProfileError).code; } };
    expect(bad({ wallet: { gold: -1, gems: 0 } })).toBe('invalid');
    expect(bad({ wallet: { gold: 5, gems: 3 } })).toBe('invalid');
    expect(bad({ flags: undefined })).toBe('invalid');
    expect(bad({ schemaVersion: 3 })).toBe('schema_version');
  });
});

describe('골드 지급(첫 클리어·별·재도전)', () => {
  it('첫 클리어 100(보스 300), ★2 20·★3 40 처음 1번(보스 2배)', () => {
    let p = S.newProfile();
    const c1 = S.completeStage(p, '1-1', sum({ coreHp: 20, totalLeaks: 0 }));
    expect(c1.gold).toEqual({ firstClear: 100, stars: 60, retry: 0, total: 160 });
    expect(c1.profile.wallet!.gold).toBe(160);
    p = c1.profile;
    const c2 = S.completeStage(p, '1-1', sum({}));
    expect(c2.gold).toEqual({ firstClear: 0, stars: 0, retry: 0, total: 0 }); // today 없으면 재도전 골드 없음
    // 보스: 첫 클리어 ★1 → 나중에 ★3
    let q = S.newProfile();
    for (const id of R1.slice(0, 8)) q = S.completeStage(q, id, sum({ coreHp: 1, totalLeaks: 9 })).profile;
    const b1 = S.completeStage(q, '1-9', sum({ coreHp: 1, totalLeaks: 9 }));
    expect(b1.gold).toEqual({ firstClear: 300, stars: 0, retry: 0, total: 300 });
    const b2 = S.completeStage(b1.profile, '1-9', sum({ coreHp: 20, totalLeaks: 0 }));
    expect(b2.gold!.stars).toBe((20 + 40) * 2);
  });
  it('패배는 골드 없음', () => {
    const c = S.completeStage(S.newProfile(), '1-1', sum({ result: 'lost', coreHp: 0 }));
    expect(c.gold!.total).toBe(0);
    expect(c.profile.wallet!.gold).toBe(0);
  });
  it('재도전 승리 20, 하루 10번, 날짜가 바뀌면 다시', () => {
    let p = S.completeStage(S.newProfile(), '1-1', sum({ coreHp: 1, totalLeaks: 9 })).profile;
    const start = p.wallet!.gold;
    const got: number[] = [];
    for (let i = 0; i < 12; i++) { const c = S.completeStage(p, '1-1', sum({ coreHp: 1, totalLeaks: 9 }), '2026-12-07'); got.push(c.gold!.retry); p = c.profile; }
    expect(got).toEqual([...Array(10).fill(20), 0, 0]);
    expect(p.wallet!.gold).toBe(start + 200);
    expect(S.completeStage(p, '1-1', sum({ coreHp: 1, totalLeaks: 9 }), '2026-12-08').gold!.retry).toBe(20);
    expect(S.completeStage(p, '1-1', sum({ result: 'lost', coreHp: 0 }), '2026-12-08').gold!.retry).toBe(0);
  });
  it('M1 별 기록이 있는 옮긴 프로필: 별 골드는 다시 그 별을 얻을 때 1번', () => {
    const p = S.parseProfile(v1Text(m1Profile()));
    const c = S.completeStage(p, '1-1', sum({ coreHp: 20, totalLeaks: 0 }));
    expect(c.gold!.stars).toBe(60);
    expect(S.completeStage(c.profile, '1-1', sum({ coreHp: 20, totalLeaks: 0 })).gold!.stars).toBe(0);
  });
  it('두 지역 첫 클리어 골드 합계 2,200', () => {
    const total = content.regions.flatMap((r) => r.stageIds).reduce((a, id) => a + (content.stages.get(id)!.waves.some((w) => w.groups.some((g) => content.enemies.get(g.enemyId)?.boss)) ? gold.firstClearBoss : gold.firstClear), 0);
    expect(total).toBe(2200);
  });
});
