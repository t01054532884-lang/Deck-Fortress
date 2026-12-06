// M2 1-E5: 오늘의 낱장 — 날짜 + 식별키 시드, 칸마다 하루 1장, 등급 비율
import { describe, expect, it } from 'vitest';
import { storyService as S, ShopError } from '../src/core';
import type { ProfileData } from '../src/core/api';
import { content } from './helpers';

const shop = content.economy!.shop!;
const err = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ShopError ? e.code : String(e); } return null; };
const rich = (gold = 10_000): ProfileData => { const p = S.newProfile(); p.wallet!.gold = gold; return p; };

describe('오늘의 낱장 (§4.1)', () => {
  it('같은 날·같은 식별키면 같은 3장, 칸 등급·값은 데이터대로', () => {
    const p = rich();
    const a = S.dailySingles!(p, '2026-12-07', 'key-a');
    expect(S.dailySingles!(S.parseProfile(S.serializeProfile(p)), '2026-12-07', 'key-a')).toEqual(a);
    expect(a.map((x) => x.slot)).toEqual([0, 1, 2]);
    expect(a[0]!.rarity).toBe('일반');
    expect(a[1]!.rarity).toBe('희귀');
    expect(['영웅', '전설']).toContain(a[2]!.rarity);
    for (const x of a) {
      expect(x.price).toBe(shop.dailySingles.price[x.rarity]);
      expect(shop.pack.pool[x.rarity]).toContain(x.cardId);
      expect(x.bought).toBe(false);
    }
  });
  it('날짜나 식별키가 바뀌면 다른 3장이 나온다(여러 날 중 대부분)', () => {
    const p = rich();
    const key = (d: string, k: string) => S.dailySingles!(p, d, k).map((x) => x.cardId).join();
    const days = Array.from({ length: 20 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    expect(new Set(days.map((d) => key(d, 'key-a'))).size).toBeGreaterThan(15);
    expect(days.filter((d) => key(d, 'key-a') !== key(d, 'key-b')).length).toBeGreaterThan(15);
    // 식별키를 안 넘기면 p.ownerKey, 없으면 'local'
    p.ownerKey = 'key-a';
    expect(key('2026-12-07', undefined as unknown as string)).toBe(key('2026-12-07', 'key-a'));
  });
  it('3번째 칸 영웅 90 · 전설 10 (식별키 2만 개, ±1%p)', () => {
    const p = rich();
    let legend = 0;
    const N = 20_000;
    for (let i = 0; i < N; i++) if (S.dailySingles!(p, '2026-12-07', `k${i}`)[2]!.rarity === '전설') legend++;
    expect(Math.abs((legend / N) * 100 - 10)).toBeLessThan(1);
  });
  it('사기: 골드 빠지고 §3 흐름, 그 칸은 오늘 다시 못 삼, 다른 칸은 삼, 다음 날 새로', () => {
    const p = rich(1000);
    const list = S.dailySingles!(p, '2026-12-07', 'k');
    delete p.collection[list[1]!.cardId];
    const r = S.buySingle!(p, 1, '2026-12-07', 'k');
    expect(r).toMatchObject({ slot: 1, cardId: list[1]!.cardId, price: 100, outcome: 'new' });
    expect(r.profile.wallet!.gold).toBe(900);
    expect(r.profile.collection[list[1]!.cardId]).toBe(1);
    expect(S.dailySingles!(r.profile, '2026-12-07', 'k').map((x) => x.bought)).toEqual([false, true, false]);
    expect(err(() => S.buySingle!(r.profile, 1, '2026-12-07', 'k'))).toBe('alreadyBought');
    const r2 = S.buySingle!(r.profile, 0, '2026-12-07', 'k');
    expect(S.dailySingles!(r2.profile, '2026-12-07', 'k').map((x) => x.bought)).toEqual([true, true, false]);
    expect(S.validateProfile(r2.profile)).toEqual([]);
    // 다음 날은 산 표시 없음, 다시 살 수 있음
    expect(S.dailySingles!(r2.profile, '2026-12-08', 'k').every((x) => !x.bought)).toBe(true);
    expect(S.buySingle!(r2.profile, 1, '2026-12-08', 'k').profile.daily!.date).toBe('2026-12-08');
  });
  it('골드 모자라면 noGold, 없는 칸은 badSlot, 원본 그대로', () => {
    const p = rich(39);
    expect(err(() => S.buySingle!(p, 0, '2026-12-07', 'k'))).toBe('noGold');
    expect(err(() => S.buySingle!(rich(), 3, '2026-12-07', 'k'))).toBe('badSlot');
    expect(p.wallet!.gold).toBe(39);
  });
  it('낱장 사기는 재도전 골드 같은 오늘 횟수를 지우지 않는다', () => {
    const p = rich(1000);
    p.daily = { date: '2026-12-07', adGold: 2, adPack: 1, retryGold: 3, singles: [] };
    const r = S.buySingle!(p, 0, '2026-12-07', 'k');
    expect(r.profile.daily).toMatchObject({ adGold: 2, adPack: 1, retryGold: 3 });
  });
});
