// VIS-02 A4: 카드 프레임(코드로 그림) 공용 — 전투 손패·덱 편집·카드 모음·상점·팩/보상 고르기·결과 뒤집기 카드가 같은 것을 쓴다.
// 테두리 5종(타워 청동·건설 돌·덫 녹슨 철·전술 보라 수정·지원 초록 나무) + 등급 보석. 모양은 style.css의 .cf 규칙 한 곳.
import { cardInfo } from './cardInfo';

export type CardKind = 'tower' | 'build' | 'trap' | 'tactic' | 'support';

export function cardKind(cardId: string): CardKind {
  const t = cardInfo(cardId).type;
  return t === '타워' ? 'tower' : t === '전술' ? 'tactic' : t === '덫' ? 'trap' : t === '지원' ? 'support' : 'build';
}

/** 등급 보석(카드 보석 안에서만 쓰는 색) */
const RARITY_GEM: Record<string, string> = { 기본: 'r0', 일반: 'r1', 희귀: 'r2', 영웅: 'r3', 전설: 'r4' };

export function gemEl(cardId: string): HTMLElement {
  const r = cardInfo(cardId).rarity ?? '';
  const g = document.createElement('span'); g.className = 'gem ' + (RARITY_GEM[r] ?? 'r0'); g.title = r; return g;
}

/** 카드 요소에 프레임(종류 테두리 + 보석)을 입힌다. 비용은 각 화면의 .cost/.dcost가 큰 보급 방울로 그려진다 */
export function applyCardFrame<T extends HTMLElement>(el: T, cardId: string): T {
  el.classList.add('cf', `k-${cardKind(cardId)}`);
  el.append(gemEl(cardId));
  return el;
}
