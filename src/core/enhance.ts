// M2 1-E6 강화 효과(명세 §5.2): 카드 정의 위에 배율로 얹은 콘텐츠를 만든다.
// 강화 단계는 카드 ID마다 하나(profile.enhance[cardId].level)라 카드 정의를 바꾸면 그 카드의 모든 장에 같이 걸린다.
import type { AdjacentEffect, CardDef, Content } from '../content/types';

/** 단계 → 효과(상대값, 예: 0.05). 상점 데이터가 없거나 0단계면 0 */
export function enhanceEffect(content: Content, level: number): number {
  const s = content.economy?.shop;
  if (!s || level <= 0) return 0;
  return s.enhance.effectPerLevel[Math.min(level, s.enhance.maxLevel) - 1] ?? 0;
}

/** 버프 크기를 상대값으로 키운다: 피해 배율 1.2 → 1 + 0.2×(1+e), 간격 배율 0.8 → 1 − 0.2×(1+e), 사거리 더하기 ×(1+e) */
function scaleAdjacent(a: AdjacentEffect, k: number): AdjacentEffect {
  const up = (m: number) => 1 + (m - 1) * k;
  const out: AdjacentEffect = { ...a };
  if (a.multiplier !== undefined) out.multiplier = a.stat === 'interval' ? 1 - (1 - a.multiplier) * k : up(a.multiplier);
  if (a.add !== undefined) out.add = a.add * k;
  if (a.byDistinctTowerKinds) out.byDistinctTowerKinds = Object.fromEntries(Object.entries(a.byDistinctTowerKinds).map(([n, m]) => [n, up(m)]));
  if (a.burn) out.burn = { ...a.burn, damagePerTick: a.burn.damagePerTick * k };
  return out;
}

/** 카드 하나에 강화 배율(1+e)을 얹은 정의. 방벽·전술은 그대로 */
export function enhancedCard(def: CardDef, e: number): CardDef {
  if (e <= 0) return def;
  const k = 1 + e;
  const out: CardDef = { ...def };
  if (def.kind === 'tower' && def.tower) {
    out.tower = { ...def.tower, damage: def.tower.damage * k };
    if (def.tower.poison) out.tower.poison = { ...def.tower.poison, damagePerTick: def.tower.poison.damagePerTick * k };
  }
  if (def.kind === 'trap' && def.trap) out.trap = { ...def.trap, damage: def.trap.damage * k };
  if (def.kind === 'support' && def.adjacentEffect) out.adjacentEffect = scaleAdjacent(def.adjacentEffect, k);
  // 전설(L04 등) 주기 효과: 켜짐 피해만 키우고 대가(냉각 간격)는 그대로
  if (def.pulseEffect) out.pulseEffect = { ...def.pulseEffect, damageMultiplier: 1 + (def.pulseEffect.damageMultiplier - 1) * k };
  return out;
}

/** levels(카드 ID → 단계)를 얹은 콘텐츠. 바뀐 게 없으면 같은 객체 */
export function contentWithEnhance(content: Content, levels: Readonly<Record<string, number>> | undefined): Content {
  if (!levels) return content;
  const changed = Object.entries(levels).filter(([id, lv]) => lv > 0 && content.cards.has(id));
  if (!changed.length) return content;
  const cards = new Map(content.cards);
  for (const [id, lv] of changed) cards.set(id, enhancedCard(content.cards.get(id)!, enhanceEffect(content, lv)));
  return { ...content, cards };
}
