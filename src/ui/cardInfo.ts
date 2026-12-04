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
