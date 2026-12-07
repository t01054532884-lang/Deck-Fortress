// M2 1-E1: economy.json 상점 부분(팩·낱장·조각·강화) 로드·검증 + 팩 확률표(packOdds)
import { describe, expect, it } from 'vitest';
import { storyService as S, packOdds, shopRarity } from '../src/core';
import { RAW_DEFAULT_CONTENT } from '../src/content';
import { loadContent, ContentError } from '../src/content/load';
import { content } from './helpers';

const shop = content.economy!.shop!;
const rawEconomy = RAW_DEFAULT_CONTENT.economy as Record<string, any>;
/** economy만 고친 원본으로 다시 로드 → 오류 문구 목록 */
function issuesWith(edit: (e: Record<string, any>) => void): string[] {
  const e = structuredClone(rawEconomy);
  edit(e);
  try { loadContent({ ...RAW_DEFAULT_CONTENT, economy: e }); return []; } catch (x) {
    if (x instanceof ContentError) return x.issues;
    throw x;
  }
}

describe('economy.json 상점 로드 (1-E1)', () => {
  it('출시판 풀 28종: 일반 15·희귀 9·영웅 3·전설 1, 카드는 모두 cards.json에 있음', () => {
    expect(shop.rarities).toEqual(['일반', '희귀', '영웅', '전설']);
    expect(Object.fromEntries(shop.rarities.map((r) => [r, shop.pack.pool[r]!.length]))).toEqual({ 일반: 15, 희귀: 9, 영웅: 3, 전설: 1 });
    for (const r of shop.rarities) for (const id of shop.pack.pool[r]!) expect(shopRarity(content, id)).toBe(r);
  });
  it('기본 등급 카드는 상점에서 일반으로 센다(rarityAlias)', () => {
    expect(content.cards.get('C01')!.rarity).toBe('기본');
    expect(shopRarity(content, 'C01')).toBe('일반');
  });
  it('명세 §2~§5 값 그대로', () => {
    expect(shop.pack.price).toBe(100);
    expect(shop.pack.pity).toEqual({ heroPacks: 10, legendPacks: 30 });
    expect(shop.pack.slots).toHaveLength(3);
    expect(shop.pack.slots[2]).toEqual({ 희귀: 85, 영웅: 13, 전설: 2 });
    expect(shop.dailySingles.price).toEqual({ 일반: 40, 희귀: 100, 영웅: 300, 전설: 900 });
    expect(shop.shards.craft).toEqual({ 일반: 40, 희귀: 100, 영웅: 400, 전설: 1600 });
    expect(shop.enhance.materials['전설']).toEqual([1, 1, 2]);
    expect(shop.enhance.goldStep).toEqual([1, 2, 3]);
    expect(shop.enhance.effectPerLevel).toEqual([0.03, 0.06, 0.09]);
  });

  it('칸 확률 합이 100이 아니면 거부', () => {
    expect(issuesWith((e) => { e.pack.slots[0]['일반'] = 70; }).join()).toMatch(/pack\.slots\[0\] 확률 합 95/);
    expect(issuesWith((e) => { e.dailySingles.slots[2]['전설'] = 20; }).join()).toMatch(/dailySingles\.slots\[2\] 확률 합 110/);
  });
  it('없는 카드·등급 다른 카드·중복 카드를 풀에 넣으면 거부', () => {
    expect(issuesWith((e) => { e.pack.pool['일반'].push('ZZ9'); }).join()).toMatch(/카드 ZZ9 없음/);
    expect(issuesWith((e) => { e.pack.pool['희귀'].push('H01'); }).join()).toMatch(/희귀 카드 H01 등급은 영웅/);
    expect(issuesWith((e) => { e.pack.pool['일반'].push('C01'); }).join()).toMatch(/C01 중복/);
  });
  it('확률이 있는 등급의 풀이 비면 거부', () => {
    expect(issuesWith((e) => { e.pack.pool['전설'] = []; }).join()).toMatch(/전설 확률이 있는데 풀이 비었음/);
  });
  it('강화 표 길이가 maxLevel과 다르거나 등급이 빠지면 거부', () => {
    expect(issuesWith((e) => { e.enhance.materials['희귀'] = [1, 2]; }).join()).toMatch(/enhance\.materials\.희귀/);
    expect(issuesWith((e) => { e.enhance.goldStep = [1, 2]; }).join()).toMatch(/goldStep/);
    expect(issuesWith((e) => { delete e.shards.craft['전설']; }).join()).toMatch(/shards\.craft에 전설 없음/);
    expect(issuesWith((e) => { e.rarityAlias['기본'] = '신화'; }).length).toBeGreaterThan(0);
  });
  it('상점 부분이 없으면(골드만) shop = null — M1 데이터 호환', () => {
    const c = loadContent({ ...RAW_DEFAULT_CONTENT, economy: { gold: rawEconomy.gold } });
    expect(c.economy!.shop).toBeNull();
    expect(c.economy!.gold.firstClear).toBe(100);
  });
});

describe('packOdds (확률 보기, 2팀 §2.8)', () => {
  const o = packOdds(content);
  it('칸 3개, 등급 순서대로, 칸 3은 희귀 이상', () => {
    expect(o.slots.map((s) => s.map((x) => x.rarity))).toEqual([['일반', '희귀', '영웅', '전설'], ['일반', '희귀', '영웅', '전설'], ['희귀', '영웅', '전설']]);
    expect(o.slots[0]!.map((x) => x.p)).toEqual([75, 20, 4.5, 0.5]);
  });
  it('카드 28줄, 카드 확률 = 등급 확률 ÷ 종 수, 칸마다 합 100', () => {
    expect(o.cards).toHaveLength(28);
    const c01 = o.cards.find((c) => c.cardId === 'C01')!;
    expect(c01).toMatchObject({ rarity: '일반', name: content.cards.get('C01')!.name, pSlot3: 0 });
    expect(c01.pSlot12).toBeCloseTo(5, 10);
    const l04 = o.cards.find((c) => c.cardId === 'L04')!;
    expect([l04.pSlot12, l04.pSlot3]).toEqual([0.5, 2]);
    expect(o.cards.find((c) => c.cardId === 'H01')!.pSlot3).toBeCloseTo(13 / 3, 10);
    expect(o.cards.reduce((a, c) => a + c.pSlot12, 0)).toBeCloseTo(100, 9);
    expect(o.cards.reduce((a, c) => a + c.pSlot3, 0)).toBeCloseTo(100, 9);
  });
  it('천장 = 데이터 값, storyService.packOdds()도 같은 값', () => {
    expect(o.pity).toEqual({ hero: 10, legend: 30 });
    expect(S.packOdds!()).toEqual(o);
  });
});
