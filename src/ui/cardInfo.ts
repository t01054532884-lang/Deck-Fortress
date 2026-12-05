// 화면 표시용 카드·적 이름/설명(데이터 원본: docs/gdd/data). 규칙 판정에는 쓰지 않는다.
import cards from '../../docs/gdd/data/cards.json';
import enemies from '../../docs/gdd/data/enemies.json';

export interface CardInfo { id: string; name: string; type: string; cost: number; effect: string; footprint: number[][]; tags: string[]; damage?: number; interval?: number; range?: number }
const C = new Map((cards as CardInfo[]).map((c) => [c.id, c]));
const E = new Map((enemies as { id: string; name: string; role: string }[]).map((e) => [e.id, e]));

export const cardInfo = (id: string): CardInfo =>
  C.get(id) ?? { id, name: id, type: '?', cost: 0, effect: '', footprint: [], tags: [] };
export const enemyName = (id: string): string => E.get(id)?.name ?? id;
export const enemyRole = (id: string): string => E.get(id)?.role ?? '';
/** 칸이 필요 없는 카드(전술). C08은 손패 대상, C07은 기지 대상. */
export const needsCell = (id: string): boolean => cardInfo(id).footprint.length > 0;
export const needsHandTarget = (id: string): boolean => id === 'C08';
export const canRotate = (id: string): boolean => cardInfo(id).tags.includes('rotate');

/** 카드 표시용 태그(아이콘 + 글자 병행, 기획서 7장: 색만으로 구분하지 않음). icon = public/art/icons 이름. */
export interface CardTag { icon: string; label: string; kind: 'kind' | 'dmg' | 'target' }
const KIND_TAG: Record<string, CardTag> = {
  건설: { icon: 'kind_construction', label: '건설', kind: 'kind' },
  타워: { icon: 'kind_tower', label: '타워', kind: 'kind' },
  전술: { icon: 'kind_tactic', label: '전술', kind: 'kind' },
};
const DMG_TAG: Record<string, CardTag> = {
  physical: { icon: 'dmg_physical', label: '물리', kind: 'dmg' },
  fire: { icon: 'dmg_fire', label: '화염', kind: 'dmg' },
  cold: { icon: 'dmg_cold', label: '냉기', kind: 'dmg' },
};
export function cardTags(id: string): CardTag[] {
  const c = cardInfo(id) as CardInfo & { damageType?: string };
  const out: CardTag[] = [];
  const k = KIND_TAG[c.type];
  if (k) out.push(k);
  const d = c.damageType ? DMG_TAG[c.damageType] : undefined;
  if (d) out.push(d);
  if (c.type === '타워') out.push(c.tags.includes('area') ? { icon: 'target_area', label: '범위', kind: 'target' } : { icon: 'target_single', label: '단일', kind: 'target' });
  return out;
}
