// M2 1-E4: 카드 만들기(조각) + 이야기 보상 카드에 §3 흐름
import { describe, expect, it } from 'vitest';
import { storyService as S, ShopError } from '../src/core';
import type { ProfileData, ResultSummary } from '../src/core/api';
import { content } from './helpers';

const shop = content.economy!.shop!;
const err = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ShopError ? e.code : String(e); } return null; };
const sum = (over: Partial<ResultSummary> = {}): ResultSummary => ({
  result: 'won', reachedWave: 8, maxWave: 8, coreHp: 20, coreMaxHp: 20, totalLeaks: 0, leaksPerWave: [], totalKills: 0, towers: [], byCard: [], slowAssistTotal: 0, deck: { deckId: null, cards: [] }, seed: 1, ...over,
});
const withShards = (n: number): ProfileData => { const p = S.newProfile(); p.shards = n; return p; };

describe('카드 만들기 (§4.2)', () => {
  it('제작값 = economy.json craft(등급별), 풀 밖(없는) 카드는 null', () => {
    expect(S.craftCost!('C01')).toBe(shop.shards.craft['일반']);
    expect(S.craftCost!('C09')).toBe(100);
    expect(S.craftCost!('H01')).toBe(400);
    expect(S.craftCost!('L04')).toBe(1600);
    expect(S.craftCost!('ZZ9')).toBeNull();
  });
  it('조각을 쓰고 §3 흐름: 없으면 new, 하나면 copy, 차면 강화 재료 — 원본은 그대로', () => {
    let p = withShards(1000);
    delete p.collection['C09'];
    const a = S.craftCard!(p, 'C09');
    expect(a).toMatchObject({ cardId: 'C09', rarity: '희귀', cost: 100, outcome: 'new' });
    expect(a.profile.shards).toBe(900);
    expect(p.shards).toBe(1000);
    p = a.profile;
    expect(S.craftCard!(p, 'C09').outcome).toBe('copy');
    p = S.craftCard!(p, 'C09').profile;
    const m = S.craftCard!(p, 'C09');
    expect(m.outcome).toBe('material');
    expect(m.profile.enhance!['C09']).toEqual({ level: 0, material: 1 });
    expect(S.validateProfile(m.profile)).toEqual([]);
  });
  it('조각 모자라면 noShards, 풀 밖이면 notInPool, 강화 3단계·제한까지 가졌으면 cardMaxed', () => {
    expect(err(() => S.craftCard!(withShards(99), 'C09'))).toBe('noShards');
    expect(err(() => S.craftCard!(withShards(1e5), 'ZZ9'))).toBe('notInPool');
    const p = withShards(1e5);
    p.collection['L04'] = 1;
    p.enhance!['L04'] = { level: 3, material: 0 };
    expect(err(() => S.craftCard!(p, 'L04'))).toBe('cardMaxed');
    p.enhance!['L04'] = { level: 2, material: 0 };
    expect(S.craftCard!(p, 'L04')).toMatchObject({ cost: 1600, outcome: 'material' });
  });
  it('craftCheck: 누르기 전에 같은 규칙으로 알려 줌', () => {
    const p = withShards(150);
    p.collection['L04'] = 1;
    p.enhance!['L04'] = { level: 3, material: 0 };
    expect(S.craftCheck!(p, 'C09')).toEqual({ cost: 100, ok: true });
    expect(S.craftCheck!(p, 'H01')).toEqual({ cost: 400, ok: false, reason: 'noShards' });
    expect(S.craftCheck!(p, 'L04')).toEqual({ cost: 1600, ok: false, reason: 'cardMaxed' });
    expect(S.craftCheck!(p, 'ZZ9')).toEqual({ cost: null, ok: false, reason: 'notInPool' });
  });
  it('아직 못 본 카드도 만들 수 있다(Q-M2E-6)', () => {
    const p = withShards(400);
    delete p.collection['H03'];
    expect(S.craftCard!(p, 'H03')).toMatchObject({ outcome: 'new', cost: 400 });
  });
});

describe('보상 카드에 §3 흐름', () => {
  it('첫 클리어 보상 카드: 이미 덱 제한만큼 있으면 강화 재료로 (outcomes)', () => {
    const p = S.newProfile();
    p.collection['C05'] = 2;
    const c = S.completeStage(p, '1-1', sum());
    expect(c.rewardCards).toEqual([{ cardId: 'C05', name: '박격포', count: 1, outcomes: ['material'] }]);
    expect(c.profile.collection['C05']).toBe(2);
    expect(c.profile.enhance!['C05']).toEqual({ level: 0, material: 1 });
  });
  it('보스 고르기 보상도 같은 흐름', () => {
    // 고르기 보상이 있는 스테이지를 찾아 첫 클리어까지 진행
    const st = [...content.stages.values()].find((s) => s.reward.pick)!;
    let p = S.newProfile();
    for (const r of content.regions) for (const id of r.stageIds) { if (id === st.id) break; p = S.completeStage(p, id, sum()).profile; }
    p = S.completeStage(p, st.id, sum()).profile;
    const cardId = st.reward.pick!.cardIds[0]!;
    p.collection[cardId] = cardId === 'L04' || content.cards.get(cardId)!.rarity === '전설' ? 1 : 2;
    const q = S.choosePick!(p, st.id, [cardId]);
    expect(q.collection[cardId]).toBe(p.collection[cardId]);
    expect(q.enhance![cardId]).toEqual({ level: 0, material: 1 });
  });
});
