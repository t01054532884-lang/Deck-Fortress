// M2 1-E7: 광고 보상 지급(grantAdReward) — 골드 +40 하루 5번, 무료 팩 하루 1번(천장 포함), 한도 넘으면 거부
import { describe, expect, it } from 'vitest';
import { storyService as S, ShopError } from '../src/core';
import type { AdRewardKind, ProfileData } from '../src/core/api';
import { content } from './helpers';

const gold = content.economy!.gold;
const shop = content.economy!.shop!;
const err = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ShopError ? e.code : String(e); } return null; };
const D1 = '2026-12-07';
const D2 = '2026-12-08';

describe('광고 보상 (§6.1)', () => {
  it('골드: adGold씩, 하루 adGoldDailyLimit번, 넘으면 adLimit이고 프로필 그대로', () => {
    let p = S.newProfile();
    const start = p.wallet!.gold;
    for (let i = 1; i <= gold.adGoldDailyLimit; i++) {
      const r = S.grantAdReward!(p, 'gold', D1);
      if (r.kind !== 'gold') throw new Error('kind');
      expect(r.gold).toBe(gold.adGold);
      expect(r.used).toBe(i);
      expect(r.limit).toBe(gold.adGoldDailyLimit);
      p = r.profile;
    }
    expect(p.wallet!.gold).toBe(start + gold.adGold * gold.adGoldDailyLimit);
    const before = JSON.stringify(p);
    expect(err(() => S.grantAdReward!(p, 'gold', D1))).toBe('adLimit');
    expect(JSON.stringify(p)).toBe(before);
    expect(S.adRewardStatus!(p, D1).gold).toEqual({ used: gold.adGoldDailyLimit, limit: gold.adGoldDailyLimit, ok: false, amount: gold.adGold });
  });

  it('날짜가 바뀌면 횟수가 0부터(골드·팩 모두)', () => {
    let p = S.newProfile();
    for (let i = 0; i < gold.adGoldDailyLimit; i++) p = S.grantAdReward!(p, 'gold', D1).profile;
    p = S.grantAdReward!(p, 'pack', D1).profile;
    expect(S.adRewardStatus!(p, D2)).toEqual({ gold: { used: 0, limit: gold.adGoldDailyLimit, ok: true, amount: gold.adGold }, pack: { used: 0, limit: shop.pack.adPackDailyLimit, ok: true } });
    const r = S.grantAdReward!(p, 'gold', D2);
    expect(r.used).toBe(1);
    expect(r.profile.daily!.date).toBe(D2);
  });

  it('팩: 골드를 쓰지 않고 3장, 천장·pending 반영, 하루 adPackDailyLimit번', () => {
    let p = S.newProfile();
    p.wallet!.gold = 0;
    const r = S.grantAdReward!(p, 'pack', D1);
    if (r.kind !== 'pack') throw new Error('kind');
    expect(r.pack.cards).toHaveLength(3);
    expect(r.used).toBe(1);
    expect(r.limit).toBe(shop.pack.adPackDailyLimit);
    expect(r.profile.wallet!.gold).toBe(0);
    expect(r.profile.pack!.opened).toBe(1);
    expect(r.profile.pack!.pending?.source).toBe('ad');
    expect(r.pack.profile).toBe(r.profile);
    p = r.profile;
    for (let i = 1; i < shop.pack.adPackDailyLimit; i++) p = S.grantAdReward!(p, 'pack', D1).profile;
    expect(err(() => S.grantAdReward!(p, 'pack', D1))).toBe('adLimit');
    expect(S.adRewardStatus!(p, D1).pack.ok).toBe(false);
  });

  it('팩 광고와 openPack(p, "ad")는 같은 결과·같은 한도를 나눠 쓴다', () => {
    const p = S.newProfile();
    const a = S.grantAdReward!(p, 'pack', D1);
    const b = S.openPack!(p, 'ad', D1);
    expect(a.profile).toEqual(b.profile);
    expect(err(() => S.grantAdReward!(b.profile, 'pack', D1))).toBe('adLimit');
  });

  it('골드·팩 한도는 따로, 재도전 골드 횟수와도 따로', () => {
    let p = S.newProfile();
    p = S.grantAdReward!(p, 'pack', D1).profile;
    const r = S.grantAdReward!(p, 'gold', D1);
    expect(r.used).toBe(1);
    expect(r.profile.daily!.retryGold).toBe(0);
    expect(r.profile.daily!.adPack).toBe(shop.pack.adPackDailyLimit >= 1 ? 1 : 0);
  });

  it('잘못된 종류·날짜 없음은 거부, 원본 프로필은 바뀌지 않음', () => {
    const p = S.newProfile();
    const before = JSON.stringify(p);
    expect(err(() => S.grantAdReward!(p, 'gems' as AdRewardKind, D1))).toBe('badKind');
    expect(err(() => S.grantAdReward!(p, 'gold', ''))).toBe('needToday');
    S.grantAdReward!(p, 'gold', D1);
    S.grantAdReward!(p, 'pack', D1);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('저장·불러오기 뒤에도 오늘 횟수가 이어진다', () => {
    let p = S.newProfile();
    p = S.grantAdReward!(p, 'gold', D1).profile;
    p = S.grantAdReward!(p, 'gold', D1).profile;
    const q: ProfileData = S.parseProfile(S.serializeProfile(p));
    expect(S.adRewardStatus!(q, D1).gold.used).toBe(2);
    expect(S.grantAdReward!(q, 'gold', D1).used).toBe(3);
  });
});
