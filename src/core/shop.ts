// M2 상점 코어(1-E1). 수치는 모두 economy.json(Content.economy.shop)에서 온다.
// 확률 보기 화면은 이 계산값만 그린다(2팀 m2-화면-계획 §2.3·§2.8).
import type { Content, ShopConfig } from '../content/types';
import type { PackOdds } from './api';

/** 상점 설정. 데이터에 없으면 오류(M1 데이터로 상점을 부르면 안 됨). */
export function shopConfig(content: Content): ShopConfig {
  const s = content.economy?.shop;
  if (!s) throw new Error('economy.json에 상점(pack) 설정이 없습니다');
  return s;
}

/** 카드의 상점 등급(카드 데이터 등급에 rarityAlias 적용, 예: 기본 → 일반). */
export function shopRarity(content: Content, cardId: string): string | undefined {
  const c = content.cards.get(cardId);
  if (!c) return undefined;
  const s = shopConfig(content);
  return s.rarityAlias[c.rarity] ?? c.rarity;
}

/**
 * 팩 확률표(%). 칸 1·2는 같은 표라 하나로 묶고(pSlot12), 3번째 칸은 pSlot3.
 * 카드 확률 = 등급 확률 ÷ 그 등급 풀 종 수. 등급 순서는 rarities, 같은 등급 안은 풀 순서.
 */
export function packOdds(content: Content): PackOdds {
  const s = shopConfig(content);
  const order = (t: Readonly<Record<string, number>>) => s.rarities.filter((r) => t[r] !== undefined).map((r) => ({ rarity: r, p: t[r]! }));
  const slots = s.pack.slots.map(order);
  const last = s.pack.slots[s.pack.slots.length - 1] ?? {};
  const early = s.pack.slots[0] ?? {};
  const cards: PackOdds['cards'] = [];
  for (const r of s.rarities) {
    const ids = s.pack.pool[r] ?? [];
    for (const id of ids) {
      cards.push({
        cardId: id, name: content.cards.get(id)?.name ?? id, rarity: r,
        pSlot12: (early[r] ?? 0) / ids.length,
        pSlot3: (last[r] ?? 0) / ids.length,
      });
    }
  }
  return { slots, cards, pity: { hero: s.pack.pity.heroPacks, legend: s.pack.pity.legendPacks } };
}
