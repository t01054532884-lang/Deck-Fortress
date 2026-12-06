// M2 1-E3: 팩 열기 — 칸별 확률(10만 팩), 천장 경계(9·10·29·30팩), 저장된 난수, pending, 새 카드 흐름(§3)
import { describe, expect, it } from 'vitest';
import { storyService as S, rollPack, grantCard, openPack, ShopError } from '../src/core';
import type { ProfileData } from '../src/core/api';
import { content } from './helpers';

const shop = content.economy!.shop!;
const RAR = shop.rarities;
/** 골드 넉넉한 v2 새 프로필 */
function rich(gold = 100_000): ProfileData {
  const p = S.newProfile();
  p.wallet!.gold = gold;
  return p;
}
const err = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ShopError ? e.code : String(e); } return null; };

describe('팩 등급 비율 (10만 팩, 표와 ±0.3%p)', () => {
  it('칸 1·2·3 등급 비율 = economy.json (천장 없이)', () => {
    const h = { rng: 12345 };
    const N = 100_000;
    const count = shop.pack.slots.map(() => Object.fromEntries(RAR.map((r) => [r, 0])) as Record<string, number>);
    for (let i = 0; i < N; i++) rollPack(shop, h, { hero: 0, legend: 0 }).cards.forEach((c, s) => { count[s]![c.rarity]!++; });
    shop.pack.slots.forEach((t, s) => {
      for (const r of RAR) expect(Math.abs((count[s]![r]! / N) * 100 - (t[r] ?? 0)), `칸 ${s + 1} ${r}`).toBeLessThan(0.3);
    });
  });
  it('같은 등급 안 카드는 고르게(칸 1 일반 15종 각 5% ±0.3)', () => {
    const h = { rng: 777 };
    const N = 100_000;
    const c: Record<string, number> = {};
    for (let i = 0; i < N; i++) { const id = rollPack(shop, h, { hero: 0, legend: 0 }).cards[0]!.cardId; c[id] = (c[id] ?? 0) + 1; }
    for (const id of shop.pack.pool['일반']!) expect(Math.abs((c[id]! / N) * 100 - 75 / 15)).toBeLessThan(0.3);
  });
});

describe('천장 경계', () => {
  const at = (hero: number, legend: number, seed: number) => rollPack(shop, { rng: seed }, { hero, legend });
  it('영웅: 이어진 수 8(9번째 팩)은 바꾸지 않고, 9(10번째 팩)면 3번째 칸이 영웅 이상', () => {
    for (let seed = 1; seed <= 300; seed++) {
      expect(at(8, 0, seed).pityHit).toBeUndefined();
      const r = at(9, 0, seed);
      expect(RAR.indexOf(r.cards[2]!.rarity)).toBeGreaterThanOrEqual(RAR.indexOf('영웅'));
    }
    // 천장 칸을 실제로 바꾼 판이 있음(칸 3 희귀 85%)
    expect(Array.from({ length: 50 }, (_, i) => at(9, 0, i + 1).pityHit).filter((x) => x === 'hero').length).toBeGreaterThan(30);
  });
  it('전설: 28(29번째 팩)은 그대로, 29(30번째 팩)면 3번째 칸 전설 — 영웅 천장보다 먼저', () => {
    for (let seed = 1; seed <= 300; seed++) {
      expect(at(0, 28, seed).pityHit).toBeUndefined();
      expect(at(0, 29, seed).cards[2]!.rarity).toBe('전설');
      expect(at(9, 29, seed).cards[2]!.rarity).toBe('전설');
    }
  });
  it('openPack 이어서 열기: 영웅·전설 없는 팩 9개 뒤 10번째 팩은 늘 영웅 이상, 수는 0으로', () => {
    let p = rich();
    let streak = 0;
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const before = p.pack!.pityHero;
      expect(before).toBe(streak);
      const r = openPack(content, p, 'gold');
      p = r.profile;
      const got = r.cards.some((c) => c.rarity === '영웅' || c.rarity === '전설');
      if (before === 9) { expect(got).toBe(true); if (r.pityHit) hits++; }
      streak = got ? 0 : streak + 1;
      expect(streak).toBeLessThan(10);
      expect(p.pack!.pityLegend).toBe(r.cards.some((c) => c.rarity === '전설') ? 0 : p.pack!.pityLegend);
    }
    expect(p.pack!.opened).toBe(400);
    expect(hits).toBeGreaterThan(0);
  });
  it('전설 천장은 전설이 나올 때만 0, 영웅만 나오면 이어진다', () => {
    let p = rich();
    let legendStreak = 0;
    for (let i = 0; i < 200; i++) {
      const r = openPack(content, p, 'gold');
      p = r.profile;
      const legend = r.cards.some((c) => c.rarity === '전설');
      if (legendStreak === 29) expect(legend).toBe(true);
      legendStreak = legend ? 0 : legendStreak + 1;
      expect(p.pack!.pityLegend).toBe(legendStreak);
    }
  });
});

describe('openPack: 값·저장된 난수·pending', () => {
  it('골드 100을 빼고, 결과는 profile.pack.pending에 이미 들어 있음 → ackPack이 지움', () => {
    const p = rich(250);
    const r = S.openPack!(p, 'gold');
    expect(r.profile.wallet!.gold).toBe(150);
    expect(r.cards).toHaveLength(3);
    expect(r.pity).toEqual({ pityHero: r.profile.pack!.pityHero, pityLegend: r.profile.pack!.pityLegend });
    expect(r.profile.pack!.pending!.cards).toEqual(r.cards);
    expect(p.wallet!.gold).toBe(250); // 원래 프로필은 그대로
    for (const c of r.cards) expect(r.profile.collection[c.cardId]! + (r.profile.enhance![c.cardId]?.material ?? 0)).toBeGreaterThan(0);
    const a = S.ackPack!(r.profile);
    expect(a.pack!.pending).toBeUndefined();
    expect(S.validateProfile(r.profile)).toEqual([]);
    expect(S.validateProfile(a)).toEqual([]);
  });
  it('골드가 모자라면 noGold, 프로필 그대로', () => {
    const p = rich(99);
    expect(err(() => S.openPack!(p, 'gold'))).toBe('noGold');
    expect(p.wallet!.gold).toBe(99);
  });
  it('같은 프로필로 다시 열면 같은 결과(저장 → 불러오기 → 다시 뽑기로 바뀌지 않음), 이어 열면 다른 난수', () => {
    const p = rich();
    const a = S.openPack!(p, 'gold');
    const reloaded = S.openPack!(S.parseProfile(S.serializeProfile(p)), 'gold');
    expect(reloaded.cards).toEqual(a.cards);
    expect(reloaded.profile.pack!.rng).toBe(a.profile.pack!.rng);
    expect(a.profile.pack!.rng).not.toBe(p.pack!.rng);
    const b = S.openPack!(a.profile, 'gold');
    expect(b.profile.pack!.rng).not.toBe(a.profile.pack!.rng);
  });
  it('첫 팩 난수는 식별키마다 다르다', () => {
    const p1 = rich(); p1.ownerKey = 'aaa';
    const p2 = rich(); p2.ownerKey = 'bbb';
    const seq = (p: ProfileData) => { const out: string[] = []; for (let i = 0; i < 5; i++) { const r = S.openPack!(p, 'gold'); p = r.profile; out.push(...r.cards.map((c) => c.cardId)); } return out.join(); };
    expect(seq(p1)).not.toBe(seq(p2));
  });
  it('광고 팩: 골드 안 씀, 하루 1번(날짜 바뀌면 다시), today 없으면 거부, 천장 수에 들어감', () => {
    const p = rich(0);
    expect(err(() => S.openPack!(p, 'ad'))).toBe('needToday');
    const r = S.openPack!(p, 'ad', '2026-12-07');
    expect(r.profile.wallet!.gold).toBe(0);
    expect(r.profile.daily!.adPack).toBe(1);
    expect(r.profile.pack!.opened).toBe(1);
    expect(r.profile.pack!.pending!.source).toBe('ad');
    expect(err(() => S.openPack!(r.profile, 'ad', '2026-12-07'))).toBe('adLimit');
    expect(S.openPack!(r.profile, 'ad', '2026-12-08').profile.daily).toMatchObject({ date: '2026-12-08', adPack: 1 });
  });
  it('손상된 pending은 validateProfile이 잡는다', () => {
    const r = S.openPack!(rich(), 'gold');
    const bad = JSON.parse(JSON.stringify(r.profile)) as ProfileData;
    bad.pack!.pending!.cards[0]!.cardId = 'ZZ9';
    expect(S.validateProfile(bad)).toContain('pack.pending');
  });
});

describe('새 카드 흐름 (§3)', () => {
  it('덱 제한 2까지 new → copy, 그다음 강화 재료, 강화 3단계면 조각(등급별)', () => {
    const p = rich();
    delete p.collection['C09'];
    expect(grantCard(content, p, 'C09')).toEqual({ outcome: 'new' });
    expect(grantCard(content, p, 'C09')).toEqual({ outcome: 'copy' });
    expect(p.collection['C09']).toBe(2);
    expect(grantCard(content, p, 'C09')).toEqual({ outcome: 'material' });
    expect(grantCard(content, p, 'C09')).toEqual({ outcome: 'material' });
    expect(p.enhance!['C09']).toEqual({ level: 0, material: 2 });
    p.enhance!['C09'] = { level: 3, material: 0 };
    const s0 = p.shards!;
    expect(grantCard(content, p, 'C09')).toEqual({ outcome: 'shards', shards: 20, amount: 20 });
    expect(p.shards).toBe(s0 + 20);
    expect(p.collection['C09']).toBe(2);
  });
  it('전설은 1장이 제한, 기본 등급은 일반 조각', () => {
    const p = rich();
    delete p.collection['L04'];
    expect(grantCard(content, p, 'L04').outcome).toBe('new');
    expect(grantCard(content, p, 'L04').outcome).toBe('material');
    p.collection['C01'] = 2;
    p.enhance!['C01'] = { level: 3, material: 0 };
    expect(grantCard(content, p, 'C01')).toEqual({ outcome: 'shards', shards: 5, amount: 5 });
  });
});
