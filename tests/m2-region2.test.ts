// M2 1-B2 지역 2 데이터(명세 §2.2·§3.2·§3.3·§9.2)와 2-9 보스 고르기 보상
import { describe, expect, it } from 'vitest';
import { storyService as S } from '../src/core';
import type { ProfileData, ResultSummary } from '../src/core/api';
import { applyContentOverride, loadContent, RAW_DEFAULT_CONTENT } from '../src/content';
import { contentForStage } from '../src/core/stage';
import { DeckFortressGame } from '../src/core/game';
import { content } from './helpers';

const sum = (over: Partial<ResultSummary> = {}): ResultSummary => ({
  result: 'won', reachedWave: 8, maxWave: 8, coreHp: 20, coreMaxHp: 20, totalLeaks: 0, leaksPerWave: [], totalKills: 0, towers: [], byCard: [], slowAssistTotal: 0, deck: { deckId: null, cards: [] }, seed: 1, ...over,
});
const R2 = ['2-1', '2-2', '2-3', '2-4', '2-5', '2-6', '2-7', '2-8', '2-9'];

describe('지역 2 데이터', () => {
  it('스테이지 9개·웨이브 수·입구 수(2-3·2-4·2-6·2-8·2-9는 입구 2개)', () => {
    expect(content.regions[1]).toMatchObject({ id: 'R2', stageIds: R2 });
    expect(R2.map((id) => content.stages.get(id)!.waves.length)).toEqual([6, 6, 7, 7, 7, 8, 8, 8, 8]);
    expect(R2.map((id) => content.stages.get(id)!.board.spawns.length)).toEqual([1, 1, 2, 2, 1, 2, 1, 2, 2]);
  });
  it('모든 지역 2 맵: 빈 판에서 모든 입구 → 기지 길이 있음', () => {
    for (const id of R2) {
      const g = DeckFortressGame.create(contentForStage(content, id), 1, contentForStage(content, id).starterDeck, {});
      const v = g.view();
      expect(v.path.length, id).toBeGreaterThan(0);
      if (v.board.spawns && v.board.spawns.length > 1) expect(v.paths!.every((p) => p.length > 0), id).toBe(true);
    }
  });
  it('표기 대응: 2-9 W8 = X@1 + 9a@2 + 5e@1 (1-G2 조정, 분열체 0.6초, 입구 번호 0/1)', () => {
    const w8 = content.stages.get('2-9')!.waves[7]!;
    expect(w8.groups.map((g) => [g.enemyId, g.count, g.spawn])).toEqual([['E07', 1, 0], ['E01', 9, 1], ['E06', 5, 0]]);
    expect(content.stages.get('2-2')!.waves[1]!.groups[0]).toMatchObject({ enemyId: 'E06', count: 4, intervalTicks: 12 });
  });
  it('보상표: 카드 11장(2-9는 C09+H02, 덱 칸 15, 고르기 N03/R02/C10 중 1)', () => {
    const cards = R2.flatMap((id) => content.stages.get(id)!.reward.cards.flatMap((e) => Array(e.count).fill(e.cardId)));
    expect(cards).toEqual(['R04', 'N03', 'C11', 'R04', 'C10', 'H01', 'N05', 'R02', 'C09', 'H02']);
    expect(content.stages.get('2-9')!.reward).toMatchObject({ deckSlots: 15, pick: { cardIds: ['N03', 'R02', 'C10'], count: 1 } });
  });
  it('로더: 입구 2개 맵에서 묶음 입구가 빠지면 오류, 고르기 후보 형식 오류', () => {
    const raw = JSON.parse(JSON.stringify(RAW_DEFAULT_CONTENT));
    raw.stages.regions[1].stages[2].waves[0].groups[0] = ['E01', 8, 0.4];
    expect(() => loadContent(raw)).toThrow();
    const raw2 = JSON.parse(JSON.stringify(RAW_DEFAULT_CONTENT));
    raw2.stages.regions[1].stages[8].firstClearReward.pick = { cardIds: ['N03'], count: 1 };
    expect(() => loadContent(raw2)).toThrow(/pick/);
    expect(applyContentOverride).toBeTypeOf('function');
  });
});

describe('지역 해금·2-9 고르기', () => {
  const clearAll = (p: ProfileData, ids: string[]) => ids.reduce((q, id) => S.completeStage(q, id, sum()).profile, p);
  const R1 = content.regions[0]!.stageIds;
  it('2-1은 1-9를 깨야 열린다', () => {
    let p = clearAll(S.newProfile(), R1.slice(0, 8));
    expect(S.listRegions(p)[1]!.stages[0]!.unlocked).toBe(false);
    const c = S.completeStage(p, '1-9', sum());
    expect(c.unlocked).toContain('2-1');
    p = c.profile;
    expect(S.listRegions(p)[1]!.stages.map((s) => s.unlocked)).toEqual([true, false, false, false, false, false, false, false, false]);
  });
  it('2-9 첫 클리어 → 고르기 대기, choosePick 1번만, 두 번째 클리어엔 고르기 없음', () => {
    const p = clearAll(S.newProfile(), [...R1, ...R2.slice(0, 8)]);
    const c = S.completeStage(p, '2-9', sum());
    expect(c.pick).toEqual({ stageId: '2-9', count: 1, cards: [{ cardId: 'N03', name: '장궁탑' }, { cardId: 'R02', name: '번개탑' }, { cardId: 'C10', name: '증폭기' }] });
    expect(c.profile.deckSlots).toBe(15);
    expect(S.listRegions(c.profile)[1]!.stages[8]).toMatchObject({ pickPending: true, reward: { pick: { count: 1 } } });
    const before = c.profile.collection.R02 ?? 0;
    expect(() => S.choosePick!(c.profile, '2-9', ['C05'])).toThrow();
    expect(() => S.choosePick!(c.profile, '2-9', ['N03', 'R02'])).toThrow();
    const q = S.choosePick!(c.profile, '2-9', ['R02']);
    expect(q.collection.R02).toBe(before + 1);
    expect(() => S.choosePick!(q, '2-9', ['N03'])).toThrow(/이미/);
    expect(S.listRegions(q)[1]!.stages[8]!.pickPending).toBe(false);
    const again = S.completeStage(q, '2-9', sum());
    expect(again.pick).toBeUndefined();
    expect(again.profile.picks).toEqual({ '2-9': { chosen: ['R02'] } });
    // 저장 → 불러오기 왕복에도 남음
    expect(S.parseProfile(S.serializeProfile(q)).picks).toEqual({ '2-9': { chosen: ['R02'] } });
  });
  it('안 고른 채 저장해도 다음에 고를 수 있다(pickPending 유지)', () => {
    const p = clearAll(S.newProfile(), [...R1, ...R2]);
    const re = S.parseProfile(S.serializeProfile(p));
    expect(re.picks).toEqual({ '2-9': {} });
    expect(S.choosePick!(re, '2-9', ['C10']).collection.C10).toBe((p.collection.C10 ?? 0) + 1);
  });
});

describe('1-G2 기준 덱·봇(입구 2개)', async () => {
  const { M2_STAGE_DECKS } = await import('./balance/m1-decks');
  const { checkDeck } = await import('../src/content');
  const { botPrep } = await import('../src/sim/bots');
  it('기준 덱: 덱 칸 12, 그 스테이지 전까지 받은 카드만(story 규칙 통과)', () => {
    const R1 = content.regions[0]!.stageIds;
    for (const [key, deck] of Object.entries(M2_STAGE_DECKS)) {
      const stage = key.replace(/[ABC]$/, '');
      const before = [...R1, ...R2.slice(0, R2.indexOf(stage))];
      const p = before.reduce((q, id) => S.completeStage(q, id, sum()).profile, S.newProfile());
      const r = checkDeck(content, deck, { rule: 'story', slots: 12, owned: p.collection });
      expect(r.issues.map((i) => i.code), key).toEqual([]);
    }
  });
  // 고정 seed 7·고정 덱이라 결과는 늘 같다. 웨이브 1~2 전투를 돌려서 무거우므로 스테이지마다 나누고
  // 전체 테스트 부하에서 기본 5초에 걸리지 않게 timeout을 넉넉히 준다(간헐 실패 = 시간 초과).
  it.each(['2-3', '2-4', '2-6', '2-8', '2-9'])('봇이 입구 2개 맵에서 두 길 모두에 공격탑을 짓는다(%s, 웨이브 3 준비 끝)', (id) => {
    {
      const c = contentForStage(content, id);
      const g = DeckFortressGame.create(c, 7, M2_STAGE_DECKS[id]!, { skipDeckRules: true });
      for (let w = 0; w < 3; w++) {
        botPrep(g, c, 'maze', { towersFirstUntilWave: 1 });
        if (w === 2) break;
        g.execute({ kind: 'startCombat', commandId: `s${w}` });
        for (let n = 0; n < 1e5 && g.view().phase === 'combat'; n++) g.advanceTicks(1);
      }
      const v = g.view();
      const covers = v.paths!.map((path) => v.structures.filter((s) => {
        const t = c.cards.get(s.cardId)!;
        return t.kind === 'tower' && path.some((q) => Math.hypot(q[0] - s.cells[0]![0], q[1] - s.cells[0]![1]) <= t.tower!.range);
      }).length);
      expect(covers.every((n) => n >= 1), `${id} ${covers}`).toBe(true);
    }
  }, 60_000);
});
